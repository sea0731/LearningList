//! HackMD API v1 (<https://hackmd.io/@hackmd-api/developer-portal>). The personal token is
//! kept in Credential Manager and only sent from here, in the `Authorization` header.

use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::State;

use crate::secrets::{SecretName, Secrets};

pub const BASE_URL: &str = "https://api.hackmd.io/v1";

/// What went wrong, for the UI to explain.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum HackmdError {
    /// Not connected yet.
    NoToken,
    /// The token is wrong or was revoked.
    InvalidToken {
        message: String,
    },
    /// The note doesn't exist (any more), or this account can't see it.
    NotFound {
        message: String,
    },
    /// Too many requests (HackMD limits calls per few minutes and per month).
    RateLimited {
        message: String,
    },
    /// No internet, or HackMD can't be reached.
    Offline {
        message: String,
    },
    Other {
        message: String,
    },
}

impl HackmdError {
    fn from_request(e: reqwest::Error) -> Self {
        // reqwest's messages contain the URL but never headers, so the token isn't in them
        if e.is_connect() || e.is_timeout() {
            HackmdError::Offline {
                message: e.to_string(),
            }
        } else {
            HackmdError::Other {
                message: e.to_string(),
            }
        }
    }

    fn storage(message: String) -> Self {
        HackmdError::Other {
            message: format!("Credential Manager: {message}"),
        }
    }

    fn from_response(status: u16, body: &str) -> Self {
        let message = serde_json::from_str::<Value>(body)
            .ok()
            .and_then(|v| {
                v.get("error")
                    .or_else(|| v.get("message"))
                    .and_then(Value::as_str)
                    .map(str::to_string)
            })
            .unwrap_or_else(|| format!("HackMD answered {status}"));
        match status {
            401 | 403 => HackmdError::InvalidToken { message },
            404 => HackmdError::NotFound { message },
            429 => HackmdError::RateLimited { message },
            _ => HackmdError::Other { message },
        }
    }
}

/// The account the token belongs to.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HackmdUser {
    pub name: String,
    #[serde(default)]
    pub user_path: Option<String>,
}

/// A note without its text (from the list).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NoteSummary {
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub tags: Vec<String>,
    /// Milliseconds since 1970; used to notice changes made on HackMD
    #[serde(default)]
    pub last_changed_at: Option<i64>,
    #[serde(default)]
    pub publish_link: Option<String>,
}

/// A note with its Markdown.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    #[serde(flatten)]
    pub summary: NoteSummary,
    #[serde(default)]
    pub content: String,
}

/// Talks to HackMD with one token.
pub struct Client {
    http: reqwest::Client,
    base: String,
    token: String,
}

impl Client {
    pub fn new(base: &str, token: &str) -> Result<Self, HackmdError> {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(30))
            .build()
            .map_err(|e| HackmdError::Other {
                message: e.to_string(),
            })?;
        Ok(Client {
            http,
            base: base.trim_end_matches('/').to_string(),
            token: token.to_string(),
        })
    }

    async fn send(&self, request: reqwest::RequestBuilder) -> Result<String, HackmdError> {
        let response = request
            .bearer_auth(&self.token)
            .send()
            .await
            .map_err(HackmdError::from_request)?;
        let status = response.status().as_u16();
        let body = response.text().await.map_err(HackmdError::from_request)?;
        if !(200..300).contains(&status) {
            return Err(HackmdError::from_response(status, &body));
        }
        Ok(body)
    }

    fn parse<T: for<'de> Deserialize<'de>>(body: &str) -> Result<T, HackmdError> {
        serde_json::from_str(body).map_err(|e| HackmdError::Other {
            message: format!("unexpected answer from HackMD: {e}"),
        })
    }

    pub async fn me(&self) -> Result<HackmdUser, HackmdError> {
        let body = self
            .send(self.http.get(format!("{}/me", self.base)))
            .await?;
        Self::parse(&body)
    }

    /// The account's own notes.
    pub async fn list_notes(&self) -> Result<Vec<NoteSummary>, HackmdError> {
        let body = self
            .send(self.http.get(format!("{}/notes", self.base)))
            .await?;
        Self::parse(&body)
    }

    pub async fn get_note(&self, id: &str) -> Result<Note, HackmdError> {
        let body = self
            .send(
                self.http
                    .get(format!("{}/notes/{}", self.base, note_id(id)?)),
            )
            .await?;
        Self::parse(&body)
    }

    /// A new note, private to the owner (HackMD takes the title from the first `# ` line).
    pub async fn create_note(&self, content: &str) -> Result<Note, HackmdError> {
        let body = self
            .send(
                self.http
                    .post(format!("{}/notes", self.base))
                    .json(&serde_json::json!({
                        "content": content,
                        "readPermission": "owner",
                        "writePermission": "owner",
                        "commentPermission": "disabled",
                    })),
            )
            .await?;
        Self::parse(&body)
    }

    /// Replaces the note's Markdown. HackMD answers `202 Accepted` without a body.
    pub async fn update_note(&self, id: &str, content: &str) -> Result<(), HackmdError> {
        self.send(
            self.http
                .patch(format!("{}/notes/{}", self.base, note_id(id)?))
                .json(&serde_json::json!({ "content": content })),
        )
        .await?;
        Ok(())
    }
}

/// Note ids go into the URL path, so only plain ids are allowed.
fn note_id(id: &str) -> Result<&str, HackmdError> {
    if !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        Ok(id)
    } else {
        Err(HackmdError::NotFound {
            message: format!("not a HackMD note id: {id}"),
        })
    }
}

/// Whether the app is connected, and as whom (asks HackMD, so a revoked token shows).
#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HackmdStatus {
    pub connected: bool,
}

fn saved_token(secrets: &Secrets) -> Result<String, HackmdError> {
    secrets
        .0
        .get(SecretName::HackmdToken)
        .map_err(HackmdError::storage)?
        .ok_or(HackmdError::NoToken)
}

fn client(secrets: &Secrets) -> Result<Client, HackmdError> {
    Client::new(BASE_URL, &saved_token(secrets)?)
}

/// Checks the token with HackMD, then saves it. A wrong token is not saved.
async fn connect(secrets: &Secrets, base: &str, token: &str) -> Result<HackmdUser, HackmdError> {
    let token = token.trim();
    if token.is_empty() {
        return Err(HackmdError::InvalidToken {
            message: "The token is empty.".into(),
        });
    }
    let user = Client::new(base, token)?.me().await?;
    secrets
        .0
        .set(SecretName::HackmdToken, token)
        .map_err(HackmdError::storage)?;
    Ok(user)
}

#[tauri::command]
pub fn hackmd_status(secrets: State<'_, Secrets>) -> Result<HackmdStatus, HackmdError> {
    let token = secrets
        .0
        .get(SecretName::HackmdToken)
        .map_err(HackmdError::storage)?;
    Ok(HackmdStatus {
        connected: token.is_some(),
    })
}

#[tauri::command]
pub async fn hackmd_connect(
    secrets: State<'_, Secrets>,
    token: String,
) -> Result<HackmdUser, HackmdError> {
    connect(&secrets, BASE_URL, &token).await
}

#[tauri::command]
pub fn hackmd_disconnect(secrets: State<'_, Secrets>) -> Result<(), HackmdError> {
    secrets
        .0
        .delete(SecretName::HackmdToken)
        .map_err(HackmdError::storage)
}

#[tauri::command]
pub async fn hackmd_me(secrets: State<'_, Secrets>) -> Result<HackmdUser, HackmdError> {
    client(&secrets)?.me().await
}

#[tauri::command]
pub async fn hackmd_notes(secrets: State<'_, Secrets>) -> Result<Vec<NoteSummary>, HackmdError> {
    client(&secrets)?.list_notes().await
}

#[tauri::command]
pub async fn hackmd_note(secrets: State<'_, Secrets>, id: String) -> Result<Note, HackmdError> {
    client(&secrets)?.get_note(&id).await
}

#[tauri::command]
pub async fn hackmd_create(
    secrets: State<'_, Secrets>,
    content: String,
) -> Result<Note, HackmdError> {
    client(&secrets)?.create_note(&content).await
}

#[tauri::command]
pub async fn hackmd_update(
    secrets: State<'_, Secrets>,
    id: String,
    content: String,
) -> Result<(), HackmdError> {
    client(&secrets)?.update_note(&id, &content).await
}

#[cfg(test)]
#[path = "tests/hackmd_tests.rs"]
mod tests;
