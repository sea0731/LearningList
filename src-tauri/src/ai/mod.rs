//! The AI study assistant. Gemini for now; the UI only knows "the AI", so another provider can
//! be added here later.

pub mod gemini;

use serde::Serialize;
use tauri::State;

use crate::secrets::{SecretName, Secrets, last4};
use gemini::ModelInfo;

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
        .connect_timeout(std::time::Duration::from_secs(10))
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

#[cfg(test)]
#[path = "../tests/ai_tests.rs"]
mod tests;
