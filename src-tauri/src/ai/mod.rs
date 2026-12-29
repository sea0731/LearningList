//! The AI study assistant. Gemini for now; the UI only knows "the AI", so another provider can
//! be added here later.

pub mod gemini;

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;

use futures_util::future::{AbortHandle, Abortable, Aborted};
use serde::{Deserialize, Serialize};
use tauri::State;
use tauri::ipc::Channel;

use crate::secrets::{SecretName, Secrets, last4};
use gemini::{AnswerEnd, ChatMessage, ModelInfo};

/// What went wrong, for the UI to explain.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum AiError {
    /// No key saved yet.
    NoKey,
    /// The key is wrong, revoked or not allowed to use the Gemini API.
    InvalidKey {
        message: String,
    },
    /// Too many requests: per minute (`daily: false`, try again soon) or the free daily
    /// amount is used up (`daily: true`).
    RateLimited {
        daily: bool,
        retry_after_secs: Option<u64>,
        message: String,
    },
    /// Google's servers are busy.
    Overloaded {
        message: String,
    },
    /// No internet (or Google can't be reached).
    Offline {
        message: String,
    },
    /// Gemini's safety filters refused the question or stopped the answer.
    Blocked {
        message: String,
    },
    Other {
        message: String,
    },
}

impl AiError {
    pub fn from_request(e: reqwest::Error) -> Self {
        // reqwest's messages contain the URL but never headers, so the key isn't in them
        if e.is_connect() || e.is_timeout() {
            AiError::Offline {
                message: e.to_string(),
            }
        } else {
            AiError::Other {
                message: e.to_string(),
            }
        }
    }

    fn storage(message: String) -> Self {
        AiError::Other {
            message: format!("Credential Manager: {message}"),
        }
    }
}

/// Whether a key is saved, and its last 4 characters (all the UI ever sees of it).
#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct KeyStatus {
    pub set: bool,
    pub last4: Option<String>,
}

pub(crate) fn http_client() -> Result<reqwest::Client, AiError> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        // A stream that goes quiet this long is dead
        .read_timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| AiError::Other {
            message: e.to_string(),
        })
}

fn key_status(secrets: &Secrets) -> Result<KeyStatus, AiError> {
    let key = secrets
        .0
        .get(SecretName::GeminiApiKey)
        .map_err(AiError::storage)?;
    Ok(KeyStatus {
        set: key.is_some(),
        last4: key.as_deref().map(last4),
    })
}

/// The saved key, or [`AiError::NoKey`].
pub(crate) fn saved_key(secrets: &Secrets) -> Result<String, AiError> {
    secrets
        .0
        .get(SecretName::GeminiApiKey)
        .map_err(AiError::storage)?
        .ok_or(AiError::NoKey)
}

/// Checks the key with Gemini, then saves it. A wrong key is not saved.
async fn save_key(secrets: &Secrets, base: &str, key: &str) -> Result<KeyStatus, AiError> {
    let key = key.trim();
    if key.is_empty() {
        return Err(AiError::InvalidKey {
            message: "The key is empty.".into(),
        });
    }
    gemini::list_models(&http_client()?, base, key).await?;
    secrets
        .0
        .set(SecretName::GeminiApiKey, key)
        .map_err(AiError::storage)?;
    key_status(secrets)
}

#[tauri::command]
pub fn ai_key_status(secrets: State<'_, Secrets>) -> Result<KeyStatus, AiError> {
    key_status(&secrets)
}

#[tauri::command]
pub async fn ai_key_save(secrets: State<'_, Secrets>, key: String) -> Result<KeyStatus, AiError> {
    save_key(&secrets, gemini::BASE_URL, &key).await
}

#[tauri::command]
pub fn ai_key_remove(secrets: State<'_, Secrets>) -> Result<KeyStatus, AiError> {
    secrets
        .0
        .delete(SecretName::GeminiApiKey)
        .map_err(AiError::storage)?;
    key_status(&secrets)
}

/// The models the saved key can use for answers.
#[tauri::command]
pub async fn ai_models(secrets: State<'_, Secrets>) -> Result<Vec<ModelInfo>, AiError> {
    let key = saved_key(&secrets)?;
    gemini::list_models(&http_client()?, gemini::BASE_URL, &key).await
}

/// One question for the AI, with the chat so far (oldest first, ending with the question).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AskRequest {
    /// Chosen by the UI, so it can cancel the answer
    pub request_id: String,
    pub model: String,
    #[serde(default)]
    pub system: String,
    pub messages: Vec<ChatMessage>,
}

/// What the UI receives while an answer is written.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum AskEvent {
    /// The next piece of the answer
    Text { text: String },
    /// Gemini is busy; trying once more after this many seconds
    Retrying { after_secs: u64 },
}

#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AskDone {
    #[serde(flatten)]
    pub end: AnswerEnd,
    /// Stopped by the user (the text so far stays)
    pub cancelled: bool,
}

/// How long to wait before the one retry. Tests use zero.
#[derive(Debug, Clone, Copy)]
pub struct RetryWaits {
    /// The most to wait after "too many requests per minute"
    pub max_rate_limit: Duration,
    /// After "Google is busy"
    pub overloaded: Duration,
}

impl RetryWaits {
    pub const NORMAL: RetryWaits = RetryWaits {
        max_rate_limit: Duration::from_secs(30),
        overloaded: Duration::from_secs(2),
    };
}

/// How long to wait before trying again, or `None` when another try can't help.
fn retry_wait(error: &AiError, waits: RetryWaits) -> Option<Duration> {
    match error {
        AiError::RateLimited {
            daily: false,
            retry_after_secs,
            ..
        } => Some(
            retry_after_secs
                .map(Duration::from_secs)
                .unwrap_or(Duration::from_secs(5))
                .min(waits.max_rate_limit),
        ),
        AiError::Overloaded { .. } => Some(waits.overloaded),
        _ => None,
    }
}

/// Streams an answer, trying once more on a short rate limit or a busy server, but only if
/// no text has arrived yet (otherwise the answer would repeat).
async fn ask(
    client: &reqwest::Client,
    base: &str,
    key: &str,
    request: &AskRequest,
    waits: RetryWaits,
    on_event: &mut (dyn FnMut(AskEvent) + Send),
) -> Result<AnswerEnd, AiError> {
    let mut retried = false;
    loop {
        let mut sent_text = false;
        let result = gemini::stream_answer(
            client,
            base,
            key,
            &request.model,
            &request.system,
            &request.messages,
            &mut |text| {
                sent_text = true;
                on_event(AskEvent::Text {
                    text: text.to_string(),
                });
            },
        )
        .await;
        match result {
            Err(error) if !retried && !sent_text => match retry_wait(&error, waits) {
                Some(wait) => {
                    retried = true;
                    on_event(AskEvent::Retrying {
                        after_secs: wait.as_secs_f64().ceil() as u64,
                    });
                    tokio::time::sleep(wait).await;
                }
                None => return Err(error),
            },
            other => return other,
        }
    }
}

/// The answers being written, so the UI can stop one.
#[derive(Default)]
pub struct Answers(Mutex<HashMap<String, AbortHandle>>);

impl Answers {
    /// Runs `answer` until it ends or [`Answers::cancel`] is called with the same id.
    async fn run<F>(&self, id: &str, answer: F) -> Result<AskDone, AiError>
    where
        F: Future<Output = Result<AnswerEnd, AiError>>,
    {
        let (handle, registration) = AbortHandle::new_pair();
        self.lock().insert(id.to_string(), handle);
        let result = Abortable::new(answer, registration).await;
        self.lock().remove(id);
        match result {
            Ok(Ok(end)) => Ok(AskDone {
                end,
                cancelled: false,
            }),
            Ok(Err(error)) => Err(error),
            Err(Aborted) => Ok(AskDone {
                cancelled: true,
                ..AskDone::default()
            }),
        }
    }

    /// Stops an answer. Does nothing if it already ended.
    fn cancel(&self, id: &str) {
        if let Some(handle) = self.lock().remove(id) {
            handle.abort();
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<String, AbortHandle>> {
        // A panic while holding the lock can't leave the map half-changed
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// Asks the AI; the answer arrives on `on_event` piece by piece.
#[tauri::command]
pub async fn ai_ask(
    secrets: State<'_, Secrets>,
    answers: State<'_, Answers>,
    request: AskRequest,
    on_event: Channel<AskEvent>,
) -> Result<AskDone, AiError> {
    let key = saved_key(&secrets)?;
    let client = http_client()?;
    let mut send = |event: AskEvent| {
        // The page may have closed; nothing to do then
        let _ = on_event.send(event);
    };
    answers
        .run(
            &request.request_id,
            ask(
                &client,
                gemini::BASE_URL,
                &key,
                &request,
                RetryWaits::NORMAL,
                &mut send,
            ),
        )
        .await
}

#[tauri::command]
pub fn ai_cancel(answers: State<'_, Answers>, request_id: String) {
    answers.cancel(&request_id);
}

#[cfg(test)]
#[path = "../tests/ai_tests.rs"]
mod tests;
