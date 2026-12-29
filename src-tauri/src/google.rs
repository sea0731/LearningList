//! Google sign-in for the YouTube Data API (read-only), and the few YouTube calls the app needs:
//! the channel name, the user's playlists, and a playlist's videos.
//!
//! OAuth for installed apps: the browser opens Google's sign-in page, Google sends the browser
//! back to `http://127.0.0.1:<port>` where this module listens once, and the code is swapped for
//! tokens with PKCE (<https://developers.google.com/identity/protocols/oauth2/native-app>).
//! The OAuth client (id + secret of a "Desktop app" client) and the refresh token live in
//! Credential Manager; the access token only in memory.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use crate::secrets::{SecretName, Secrets};

const SCOPE: &str = "https://www.googleapis.com/auth/youtube.readonly";

/// Where Google lives (tests use a fake server).
#[derive(Debug, Clone)]
pub struct Endpoints {
    pub auth: String,
    pub token: String,
    pub revoke: String,
    pub api: String,
}

impl Endpoints {
    pub fn google() -> Self {
        Endpoints {
            auth: "https://accounts.google.com/o/oauth2/v2/auth".into(),
            token: "https://oauth2.googleapis.com/token".into(),
            revoke: "https://oauth2.googleapis.com/revoke".into(),
            api: "https://www.googleapis.com/youtube/v3".into(),
        }
    }
}

/// What went wrong, for the UI to explain.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum YoutubeError {
    /// The OAuth client (id + secret) isn't entered yet.
    NoClient,
    /// Not connected, or the connection ended (in Testing mode, after 7 days): connect again.
    NotConnected {
        message: String,
    },
    /// The sign-in was cancelled in the browser, or took too long.
    Cancelled {
        message: String,
    },
    /// Google refused the sign-in (wrong client id/secret, API not enabled, …).
    AuthFailed {
        message: String,
    },
    /// The daily YouTube API quota is used up.
    QuotaExceeded {
        message: String,
    },
    /// The playlist doesn't exist or is private.
    NotFound {
        message: String,
    },
    Offline {
        message: String,
    },
    Other {
        message: String,
    },
}

impl YoutubeError {
    fn from_request(e: reqwest::Error) -> Self {
        if e.is_connect() || e.is_timeout() {
            YoutubeError::Offline {
                message: e.to_string(),
            }
        } else {
            YoutubeError::Other {
                message: e.to_string(),
            }
        }
    }

    fn storage(message: String) -> Self {
        YoutubeError::Other {
            message: format!("Credential Manager: {message}"),
        }
    }

    /// From a YouTube Data API error answer.
    fn from_api(status: u16, body: &str) -> Self {
        let v: Value = serde_json::from_str(body).unwrap_or(Value::Null);
        let message = v["error"]["message"]
            .as_str()
            .map(str::to_string)
            .unwrap_or_else(|| format!("YouTube answered {status}"));
        let reason = v["error"]["errors"][0]["reason"].as_str().unwrap_or("");
        match status {
            401 => YoutubeError::NotConnected { message },
            403 if reason.contains("quota") || reason == "rateLimitExceeded" => {
                YoutubeError::QuotaExceeded { message }
            }
            404 => YoutubeError::NotFound { message },
            _ => YoutubeError::Other { message },
        }
    }

    /// From an OAuth token endpoint error answer.
    fn from_token(status: u16, body: &str) -> Self {
        let v: Value = serde_json::from_str(body).unwrap_or(Value::Null);
        let error = v["error"].as_str().unwrap_or("");
        let message = v["error_description"]
            .as_str()
            .unwrap_or(if error.is_empty() {
                "no details"
            } else {
                error
            })
            .to_string();
        if error == "invalid_grant" {
            // The refresh token expired or was revoked
            YoutubeError::NotConnected { message }
        } else {
            YoutubeError::AuthFailed {
                message: format!("{message} ({status})"),
            }
        }
    }
}

/// The OAuth client of type "Desktop app" from Google Cloud.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OAuthClient {
    pub id: String,
    pub secret: String,
}

fn http() -> Result<reqwest::Client, YoutubeError> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| YoutubeError::Other {
            message: e.to_string(),
        })
}

fn random_text(bytes: usize) -> Result<String, YoutubeError> {
    let mut buf = vec![0u8; bytes];
    getrandom::fill(&mut buf).map_err(|e| YoutubeError::Other {
        message: e.to_string(),
    })?;
    Ok(URL_SAFE_NO_PAD.encode(buf))
}

/// PKCE: the verifier stays here, Google sees only its hash.
fn pkce_challenge(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

#[derive(Deserialize)]
struct TokenAnswer {
    access_token: String,
    #[serde(default)]
    expires_in: Option<u64>,
    #[serde(default)]
    refresh_token: Option<String>,
}

/// The sign-in page's address.
fn auth_url(
    endpoints: &Endpoints,
    client: &OAuthClient,
    redirect: &str,
    state: &str,
    challenge: &str,
) -> String {
    let mut url = url::Url::parse(&endpoints.auth).expect("valid auth endpoint");
    url.query_pairs_mut()
        .append_pair("client_id", &client.id)
        .append_pair("redirect_uri", redirect)
        .append_pair("response_type", "code")
        .append_pair("scope", SCOPE)
        .append_pair("code_challenge", challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", state)
        // A refresh token, every time (Google only sends one with consent)
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent");
    url.into()
}

const PAGE_DONE: &str = "<!doctype html><meta charset=utf-8><title>LearningList</title>\
<body style=\"font-family:sans-serif;margin:3em\"><h1>Connected</h1>\
<p>You can close this tab and go back to LearningList.</p>";
const PAGE_FAILED: &str = "<!doctype html><meta charset=utf-8><title>LearningList</title>\
<body style=\"font-family:sans-serif;margin:3em\"><h1>Not connected</h1>\
<p>Go back to LearningList to see why.</p>";

/// Waits for the browser to come back to the loopback address, and returns the code.
async fn wait_for_code(listener: TcpListener, state: &str) -> Result<String, YoutubeError> {
    loop {
        let (mut socket, _) = listener.accept().await.map_err(|e| YoutubeError::Other {
            message: e.to_string(),
        })?;
        let mut buf = vec![0u8; 8192];
        let n = socket.read(&mut buf).await.unwrap_or(0);
        let request = String::from_utf8_lossy(&buf[..n]);
        // "GET /?code=…&state=… HTTP/1.1"
        let target = request.split_whitespace().nth(1).unwrap_or("/");
        let url = url::Url::parse(&format!("http://127.0.0.1{target}"));
        let Ok(url) = url else { continue };
        let query: Vec<(String, String)> = url.query_pairs().into_owned().collect();
        let get = |key: &str| query.iter().find(|(k, _)| k == key).map(|(_, v)| v.clone());
        // Other requests (e.g. the browser asking for a favicon) are not the answer
        if get("code").is_none() && get("error").is_none() {
            let _ = socket
                .write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n")
                .await;
            continue;
        }
        let result = match (get("state"), get("code"), get("error")) {
            (Some(s), Some(code), None) if s == state => Ok(code),
            (_, _, Some(error)) if error == "access_denied" => Err(YoutubeError::Cancelled {
                message: "The sign-in was cancelled.".into(),
            }),
            (_, _, Some(error)) => Err(YoutubeError::AuthFailed { message: error }),
            _ => Err(YoutubeError::AuthFailed {
                message: "The answer from the browser didn't match this sign-in.".into(),
            }),
        };
        let page = if result.is_ok() {
            PAGE_DONE
        } else {
            PAGE_FAILED
        };
        let _ = socket
            .write_all(
                format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n\
                     Content-Length: {}\r\nConnection: close\r\n\r\n{page}",
                    page.len()
                )
                .as_bytes(),
            )
            .await;
        let _ = socket.shutdown().await;
        return result;
    }
}

/// Swaps a code or a refresh token for an access token.
async fn token_request(
    http: &reqwest::Client,
    endpoints: &Endpoints,
    form: &[(&str, &str)],
) -> Result<TokenAnswer, YoutubeError> {
    let response = http
        .post(&endpoints.token)
        .form(form)
        .send()
        .await
        .map_err(YoutubeError::from_request)?;
    let status = response.status().as_u16();
    let body = response.text().await.map_err(YoutubeError::from_request)?;
    if status != 200 {
        return Err(YoutubeError::from_token(status, &body));
    }
    serde_json::from_str(&body).map_err(|e| YoutubeError::Other {
        message: format!("unexpected answer from Google: {e}"),
    })
}

/// The access token in memory, and until when it can be used.
#[derive(Default)]
pub struct GoogleSession(Mutex<Option<(String, Instant)>>);

impl GoogleSession {
    fn get(&self) -> Option<String> {
        let guard = self.0.lock().unwrap_or_else(|e| e.into_inner());
        guard
            .as_ref()
            .filter(|(_, until)| Instant::now() < *until)
            .map(|(token, _)| token.clone())
    }

    fn set(&self, token: String, expires_in: Option<u64>) {
        // A minute early, so it doesn't expire on the way
        let secs = expires_in.unwrap_or(3600).saturating_sub(60);
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) =
            Some((token, Instant::now() + Duration::from_secs(secs)));
    }

    fn clear(&self) {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = None;
    }
}

/// Everything a YouTube call needs.
pub struct Google<'a> {
    pub http: reqwest::Client,
    pub endpoints: Endpoints,
    pub secrets: &'a Secrets,
    pub session: &'a GoogleSession,
}

impl Google<'_> {
    fn client(&self) -> Result<OAuthClient, YoutubeError> {
        let get = |name| {
            self.secrets
                .0
                .get(name)
                .map_err(YoutubeError::storage)?
                .ok_or(YoutubeError::NoClient)
        };
        Ok(OAuthClient {
            id: get(SecretName::GoogleClientId)?,
            secret: get(SecretName::GoogleClientSecret)?,
        })
    }

    fn refresh_token(&self) -> Result<String, YoutubeError> {
        self.secrets
            .0
            .get(SecretName::GoogleRefreshToken)
            .map_err(YoutubeError::storage)?
            .ok_or(YoutubeError::NotConnected {
                message: "Not connected to YouTube.".into(),
            })
    }

    /// Signs in through the browser (`open` gets the sign-in page's address) and keeps the
    /// refresh token.
    pub async fn connect(
        &self,
        open: impl FnOnce(&str) -> Result<(), String>,
        wait: Duration,
    ) -> Result<(), YoutubeError> {
        let client = self.client()?;
        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .map_err(|e| YoutubeError::Other {
                message: format!("can't listen for the browser: {e}"),
            })?;
        let port = listener
            .local_addr()
            .map_err(|e| YoutubeError::Other {
                message: e.to_string(),
            })?
            .port();
        let redirect = format!("http://127.0.0.1:{port}");
        let verifier = random_text(64)?;
        let state = random_text(16)?;
        let url = auth_url(
            &self.endpoints,
            &client,
            &redirect,
            &state,
            &pkce_challenge(&verifier),
        );
        open(&url).map_err(|message| YoutubeError::Other { message })?;

        let code = tokio::time::timeout(wait, wait_for_code(listener, &state))
            .await
            .map_err(|_| YoutubeError::Cancelled {
                message: "The sign-in took too long.".into(),
            })??;
        let answer = token_request(
            &self.http,
            &self.endpoints,
            &[
                ("grant_type", "authorization_code"),
                ("code", &code),
                ("client_id", &client.id),
                ("client_secret", &client.secret),
                ("redirect_uri", &redirect),
                ("code_verifier", &verifier),
            ],
        )
        .await?;
        let refresh = answer
            .refresh_token
            .ok_or_else(|| YoutubeError::AuthFailed {
                message: "Google sent no refresh token.".into(),
            })?;
        self.secrets
            .0
            .set(SecretName::GoogleRefreshToken, &refresh)
            .map_err(YoutubeError::storage)?;
        self.session.set(answer.access_token, answer.expires_in);
        Ok(())
    }

    /// An access token: the one in memory, or a new one from the refresh token.
    async fn access_token(&self) -> Result<String, YoutubeError> {
        if let Some(token) = self.session.get() {
            return Ok(token);
        }
        let client = self.client()?;
        let refresh = self.refresh_token()?;
        let answer = token_request(
            &self.http,
            &self.endpoints,
            &[
                ("grant_type", "refresh_token"),
                ("refresh_token", &refresh),
                ("client_id", &client.id),
                ("client_secret", &client.secret),
            ],
        )
        .await;
        let answer = match answer {
            Err(YoutubeError::NotConnected { message }) => {
                // The refresh token is dead; connecting again is the only way
                let _ = self.secrets.0.delete(SecretName::GoogleRefreshToken);
                return Err(YoutubeError::NotConnected { message });
            }
            other => other?,
        };
        self.session
            .set(answer.access_token.clone(), answer.expires_in);
        Ok(answer.access_token)
    }

    /// A YouTube Data API GET. On 401 the token is renewed and the call tried once more.
    pub async fn api_get(&self, path: &str, query: &[(&str, &str)]) -> Result<Value, YoutubeError> {
        let mut retried = false;
        loop {
            let token = self.access_token().await?;
            let response = self
                .http
                .get(format!("{}/{path}", self.endpoints.api))
                .query(query)
                .bearer_auth(&token)
                .send()
                .await
                .map_err(YoutubeError::from_request)?;
            let status = response.status().as_u16();
            let body = response.text().await.map_err(YoutubeError::from_request)?;
            if status == 401 && !retried {
                retried = true;
                self.session.clear();
                continue;
            }
            if status != 200 {
                return Err(YoutubeError::from_api(status, &body));
            }
            return serde_json::from_str(&body).map_err(|e| YoutubeError::Other {
                message: format!("unexpected answer from YouTube: {e}"),
            });
        }
    }

    /// The signed-in user's channel name.
    pub async fn channel(&self) -> Result<Channel, YoutubeError> {
        let v = self
            .api_get("channels", &[("part", "snippet"), ("mine", "true")])
            .await?;
        let title = v["items"][0]["snippet"]["title"]
            .as_str()
            .unwrap_or("(no channel)")
            .to_string();
        Ok(Channel { title })
    }

    /// All `items` of a paged list call, following `nextPageToken` (at most `MAX_PAGES` pages).
    async fn all_items(
        &self,
        path: &str,
        query: &[(&str, &str)],
    ) -> Result<Vec<Value>, YoutubeError> {
        let mut items = Vec::new();
        let mut page_token = String::new();
        for _ in 0..MAX_PAGES {
            let mut q = query.to_vec();
            q.push(("maxResults", "50"));
            if !page_token.is_empty() {
                q.push(("pageToken", &page_token));
            }
            let v = self.api_get(path, &q).await?;
            if let Some(page) = v["items"].as_array() {
                items.extend(page.iter().cloned());
            }
            match v["nextPageToken"].as_str() {
                Some(next) if !next.is_empty() => page_token = next.to_string(),
                _ => break,
            }
        }
        Ok(items)
    }

    /// The signed-in user's own playlists.
    pub async fn my_playlists(&self) -> Result<Vec<PlaylistSummary>, YoutubeError> {
        let items = self
            .all_items(
                "playlists",
                &[("part", "snippet,contentDetails"), ("mine", "true")],
            )
            .await?;
        Ok(items
            .iter()
            .filter_map(|p| {
                Some(PlaylistSummary {
                    id: p["id"].as_str()?.to_string(),
                    title: text(&p["snippet"]["title"]),
                    video_count: p["contentDetails"]["itemCount"].as_u64().unwrap_or(0),
                })
            })
            .collect())
    }

    /// A playlist with its videos in order. Deleted and private videos are left out (counted
    /// in `skipped`).
    pub async fn playlist(&self, playlist_id: &str) -> Result<Playlist, YoutubeError> {
        if !is_playlist_id(playlist_id) {
            return Err(YoutubeError::NotFound {
                message: "that's not a playlist id".into(),
            });
        }
        let found = self
            .api_get("playlists", &[("part", "snippet"), ("id", playlist_id)])
            .await?;
        let Some(info) = found["items"].as_array().and_then(|a| a.first()) else {
            return Err(YoutubeError::NotFound {
                message: "no such playlist".into(),
            });
        };
        let items = self
            .all_items(
                "playlistItems",
                &[("part", "snippet,status"), ("playlistId", playlist_id)],
            )
            .await?;
        let mut videos = Vec::new();
        let mut skipped = 0;
        for item in &items {
            match playlist_video(item) {
                Some(v) => videos.push(v),
                None => skipped += 1,
            }
        }
        Ok(Playlist {
            id: playlist_id.to_string(),
            title: text(&info["snippet"]["title"]),
            channel: text(&info["snippet"]["channelTitle"]),
            videos,
            skipped,
        })
    }

    /// Forgets the connection, and tells Google the token is no longer used.
    pub async fn disconnect(&self) -> Result<(), YoutubeError> {
        if let Ok(token) = self.refresh_token() {
            // Best effort: offline, the token just expires on its own
            let _ = self
                .http
                .post(&self.endpoints.revoke)
                .form(&[("token", token.as_str())])
                .send()
                .await;
        }
        self.session.clear();
        self.secrets
            .0
            .delete(SecretName::GoogleRefreshToken)
            .map_err(YoutubeError::storage)
    }
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Channel {
    pub title: String,
}

/// Pages of 50 followed at most: 2,500 videos, and quota for any real playlist.
const MAX_PAGES: usize = 50;

fn text(v: &Value) -> String {
    v.as_str().unwrap_or("").trim().to_string()
}

/// Playlist ids are letters, digits, `-` and `_` (e.g. `PL…`, `OLAK5uy_…`).
pub fn is_playlist_id(id: &str) -> bool {
    (2..=64).contains(&id.len())
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// The video of a playlist item, or `None` when it was deleted or is private.
fn playlist_video(item: &Value) -> Option<PlaylistVideo> {
    let snippet = &item["snippet"];
    let video_id = snippet["resourceId"]["videoId"].as_str()?;
    let private = item["status"]["privacyStatus"].as_str() == Some("private");
    // Deleted and private videos have no owner channel
    let channel = snippet["videoOwnerChannelTitle"].as_str()?;
    if private || video_id.len() != 11 {
        return None;
    }
    Some(PlaylistVideo {
        video_id: video_id.to_string(),
        title: text(&snippet["title"]),
        channel: channel.trim().to_string(),
    })
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistSummary {
    pub id: String,
    pub title: String,
    pub video_count: u64,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistVideo {
    pub video_id: String,
    pub title: String,
    pub channel: String,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Playlist {
    pub id: String,
    pub title: String,
    pub channel: String,
    pub videos: Vec<PlaylistVideo>,
    /// Deleted or private videos left out
    pub skipped: u32,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct YoutubeStatus {
    /// The OAuth client is entered
    pub client_set: bool,
    /// A refresh token is saved
    pub connected: bool,
}

fn google<'a>(
    secrets: &'a Secrets,
    session: &'a GoogleSession,
) -> Result<Google<'a>, YoutubeError> {
    Ok(Google {
        http: http()?,
        endpoints: Endpoints::google(),
        secrets,
        session,
    })
}

fn has(secrets: &Secrets, name: SecretName) -> Result<bool, YoutubeError> {
    Ok(secrets
        .0
        .get(name)
        .map_err(YoutubeError::storage)?
        .is_some())
}

#[tauri::command]
pub fn youtube_status(secrets: State<'_, Secrets>) -> Result<YoutubeStatus, YoutubeError> {
    Ok(YoutubeStatus {
        client_set: has(&secrets, SecretName::GoogleClientId)?
            && has(&secrets, SecretName::GoogleClientSecret)?,
        connected: has(&secrets, SecretName::GoogleRefreshToken)?,
    })
}

/// Saves the "Desktop app" OAuth client from Google Cloud.
#[tauri::command]
pub fn youtube_save_client(
    secrets: State<'_, Secrets>,
    session: State<'_, GoogleSession>,
    client_id: String,
    client_secret: String,
) -> Result<(), YoutubeError> {
    save_client(&secrets, &session, &client_id, &client_secret)
}

fn save_client(
    secrets: &Secrets,
    session: &GoogleSession,
    client_id: &str,
    client_secret: &str,
) -> Result<(), YoutubeError> {
    let (id, secret) = (client_id.trim(), client_secret.trim());
    if !id.ends_with(".apps.googleusercontent.com") || secret.is_empty() {
        return Err(YoutubeError::AuthFailed {
            message: "The client ID ends with .apps.googleusercontent.com, and the secret can't be empty.".into(),
        });
    }
    let set = |name, value| secrets.0.set(name, value).map_err(YoutubeError::storage);
    set(SecretName::GoogleClientId, id)?;
    set(SecretName::GoogleClientSecret, secret)?;
    // A new client needs a new sign-in
    session.clear();
    let _ = secrets.0.delete(SecretName::GoogleRefreshToken);
    Ok(())
}

/// Opens Google's sign-in in the browser and waits (up to 5 minutes) for it to come back.
#[tauri::command]
pub async fn youtube_connect(
    app: AppHandle,
    secrets: State<'_, Secrets>,
    session: State<'_, GoogleSession>,
) -> Result<Channel, YoutubeError> {
    use tauri_plugin_opener::OpenerExt;
    let g = google(&secrets, &session)?;
    g.connect(
        |url| {
            app.opener()
                .open_url(url, None::<&str>)
                .map_err(|e| e.to_string())
        },
        Duration::from_secs(300),
    )
    .await?;
    g.channel().await
}

#[tauri::command]
pub async fn youtube_channel(
    secrets: State<'_, Secrets>,
    session: State<'_, GoogleSession>,
) -> Result<Channel, YoutubeError> {
    google(&secrets, &session)?.channel().await
}

#[tauri::command]
pub async fn youtube_playlists(
    secrets: State<'_, Secrets>,
    session: State<'_, GoogleSession>,
) -> Result<Vec<PlaylistSummary>, YoutubeError> {
    google(&secrets, &session)?.my_playlists().await
}

#[tauri::command]
pub async fn youtube_playlist(
    secrets: State<'_, Secrets>,
    session: State<'_, GoogleSession>,
    playlist_id: String,
) -> Result<Playlist, YoutubeError> {
    google(&secrets, &session)?.playlist(&playlist_id).await
}

#[tauri::command]
pub async fn youtube_disconnect(
    secrets: State<'_, Secrets>,
    session: State<'_, GoogleSession>,
) -> Result<(), YoutubeError> {
    google(&secrets, &session)?.disconnect().await
}

#[cfg(test)]
#[path = "tests/google_tests.rs"]
mod tests;
