//! Google Gemini API (<https://ai.google.dev/api>). The key goes in the `x-goog-api-key`
//! header, never in the URL, so it can't end up in a log.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::AiError;

pub const BASE_URL: &str = "https://generativelanguage.googleapis.com";

/// A model the key may use for text answers.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    /// e.g. `gemini-2.5-flash` (without the `models/` prefix)
    pub id: String,
    pub display_name: String,
    pub input_token_limit: Option<u64>,
    pub output_token_limit: Option<u64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ModelList {
    #[serde(default)]
    models: Vec<RawModel>,
    next_page_token: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawModel {
    name: String,
    display_name: Option<String>,
    input_token_limit: Option<u64>,
    output_token_limit: Option<u64>,
    #[serde(default)]
    supported_generation_methods: Vec<String>,
}

/// The models that can write answers (`generateContent`). Also proves the key works: listing
/// models uses none of the free quota.
pub async fn list_models(
    client: &reqwest::Client,
    base: &str,
    key: &str,
) -> Result<Vec<ModelInfo>, AiError> {
    let mut models = Vec::new();
    let mut page_token: Option<String> = None;
    // A few pages at most; Google lists well under 1000 models
    for _ in 0..10 {
        let mut request = client
            .get(format!("{base}/v1beta/models"))
            .header("x-goog-api-key", key)
            .query(&[("pageSize", "1000")]);
        if let Some(token) = &page_token {
            request = request.query(&[("pageToken", token.as_str())]);
        }
        let response = request.send().await.map_err(AiError::from_request)?;
        let status = response.status().as_u16();
        let body = response.text().await.map_err(AiError::from_request)?;
        if status != 200 {
            return Err(error_from_response(status, &body));
        }
        let list: ModelList = serde_json::from_str(&body).map_err(|e| AiError::Other {
            message: format!("unexpected answer from Gemini: {e}"),
        })?;
        models.extend(
            list.models
                .into_iter()
                .filter(|m| {
                    m.supported_generation_methods
                        .iter()
                        .any(|g| g == "generateContent")
                })
                .map(|m| {
                    let id = m
                        .name
                        .strip_prefix("models/")
                        .unwrap_or(&m.name)
                        .to_string();
                    ModelInfo {
                        display_name: m.display_name.unwrap_or_else(|| id.clone()),
                        id,
                        input_token_limit: m.input_token_limit,
                        output_token_limit: m.output_token_limit,
                    }
                }),
        );
        match list.next_page_token {
            Some(token) if !token.is_empty() => page_token = Some(token),
            _ => break,
        }
    }
    Ok(models)
}

/// Who wrote a message in the chat. Gemini calls the assistant `model`.
#[derive(Debug, Clone, Copy, Default, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Role {
    #[default]
    User,
    Assistant,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub role: Role,
    pub text: String,
    /// A public YouTube video Gemini should watch for this message
    /// (`https://www.youtube.com/watch?v=…`). Uses a lot of the free quota.
    #[serde(default)]
    pub video_url: Option<String>,
}

/// Only YouTube watch links go to Gemini as video, nothing else from the page.
fn is_youtube_watch_url(url: &str) -> bool {
    url.strip_prefix("https://www.youtube.com/watch?v=")
        .is_some_and(|id| {
            id.len() == 11
                && id
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        })
}

/// How an answer ended.
#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AnswerEnd {
    /// Gemini's `finishReason`, e.g. `STOP` or `MAX_TOKENS` (answer cut short)
    pub finish_reason: Option<String>,
    pub input_tokens: Option<u64>,
    pub output_tokens: Option<u64>,
}

/// Finish reasons that mean Gemini refused to write (more of) the answer.
const BLOCKED: &[&str] = &[
    "SAFETY",
    "PROHIBITED_CONTENT",
    "BLOCKLIST",
    "SPII",
    "RECITATION",
    "IMAGE_SAFETY",
];

fn request_body(system: &str, messages: &[ChatMessage]) -> Result<Value, AiError> {
    let mut with_video = false;
    let mut contents = Vec::with_capacity(messages.len());
    for m in messages {
        let mut parts = Vec::new();
        if let Some(url) = &m.video_url {
            if !is_youtube_watch_url(url) {
                return Err(AiError::Other {
                    message: format!("not a YouTube video link: {url}"),
                });
            }
            with_video = true;
            parts.push(serde_json::json!({ "fileData": { "fileUri": url } }));
        }
        parts.push(serde_json::json!({ "text": m.text }));
        contents.push(serde_json::json!({
            "role": match m.role { Role::User => "user", Role::Assistant => "model" },
            "parts": parts,
        }));
    }
    let mut body = serde_json::json!({ "contents": contents });
    if !system.trim().is_empty() {
        body["systemInstruction"] = serde_json::json!({ "parts": [{ "text": system }] });
    }
    if with_video {
        // About a third of the tokens per second of video; enough to follow a lesson
        body["generationConfig"] = serde_json::json!({ "mediaResolution": "MEDIA_RESOLUTION_LOW" });
    }
    Ok(body)
}

/// Streams one answer. Each piece of text is passed to `on_text` as it arrives.
pub async fn stream_answer(
    client: &reqwest::Client,
    base: &str,
    key: &str,
    model: &str,
    system: &str,
    messages: &[ChatMessage],
    on_text: &mut (dyn FnMut(&str) + Send),
) -> Result<AnswerEnd, AiError> {
    use eventsource_stream::Eventsource;
    use futures_util::StreamExt;

    let response = client
        .post(format!(
            "{base}/v1beta/models/{model}:streamGenerateContent"
        ))
        .query(&[("alt", "sse")])
        .header("x-goog-api-key", key)
        .json(&request_body(system, messages)?)
        .send()
        .await
        .map_err(AiError::from_request)?;
    let status = response.status().as_u16();
    if status != 200 {
        let body = response.text().await.map_err(AiError::from_request)?;
        return Err(error_from_response(status, &body));
    }

    let mut end = AnswerEnd::default();
    let mut events = response.bytes_stream().eventsource();
    while let Some(event) = events.next().await {
        let event = event.map_err(|e| match e {
            eventsource_stream::EventStreamError::Transport(e) => AiError::from_request(e),
            other => AiError::Other {
                message: other.to_string(),
            },
        })?;
        if event.data.trim().is_empty() {
            continue;
        }
        let chunk: Value = serde_json::from_str(&event.data).map_err(|e| AiError::Other {
            message: format!("unexpected answer from Gemini: {e}"),
        })?;
        if chunk.get("error").is_some() {
            let code = chunk["error"]["code"].as_u64().unwrap_or(500) as u16;
            return Err(error_from_response(code, &event.data));
        }
        if let Some(reason) = chunk["promptFeedback"]["blockReason"].as_str() {
            return Err(AiError::Blocked {
                message: format!("Gemini refused the question ({reason})."),
            });
        }
        let candidate = &chunk["candidates"][0];
        if let Some(parts) = candidate["content"]["parts"].as_array() {
            for part in parts {
                // Thought summaries are the model's working, not the answer
                if part["thought"].as_bool() == Some(true) {
                    continue;
                }
                if let Some(text) = part["text"].as_str().filter(|t| !t.is_empty()) {
                    on_text(text);
                }
            }
        }
        if let Some(reason) = candidate["finishReason"].as_str() {
            if BLOCKED.contains(&reason) {
                return Err(AiError::Blocked {
                    message: format!("Gemini stopped the answer ({reason})."),
                });
            }
            end.finish_reason = Some(reason.to_string());
        }
        let usage = &chunk["usageMetadata"];
        if let Some(n) = usage["promptTokenCount"].as_u64() {
            end.input_tokens = Some(n);
        }
        if let Some(n) = usage["candidatesTokenCount"].as_u64() {
            end.output_tokens = Some(n);
        }
    }
    Ok(end)
}

/// Turns Gemini's error answer (`{"error": {"code", "message", "status", "details"}}`) into an
/// [`AiError`].
pub fn error_from_response(status: u16, body: &str) -> AiError {
    let error = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|v| v.get("error").cloned())
        .unwrap_or(Value::Null);
    let message = error
        .get("message")
        .and_then(Value::as_str)
        .map(str::to_string)
        .unwrap_or_else(|| format!("Gemini answered {status}"));
    let details: Vec<Value> = error
        .get("details")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let detail = |kind: &str| {
        details.iter().find(|d| {
            d.get("@type")
                .and_then(Value::as_str)
                .is_some_and(|t| t.ends_with(kind))
        })
    };
    let reason = detail("ErrorInfo")
        .and_then(|d| d.get("reason"))
        .and_then(Value::as_str)
        .unwrap_or("");

    match status {
        400 if reason == "API_KEY_INVALID" => AiError::InvalidKey { message },
        401 | 403 => AiError::InvalidKey { message },
        429 => {
            let daily = detail("QuotaFailure")
                .and_then(|d| d.get("violations"))
                .and_then(Value::as_array)
                .is_some_and(|violations| {
                    violations.iter().any(|v| {
                        v.get("quotaId")
                            .and_then(Value::as_str)
                            .is_some_and(|id| id.contains("PerDay"))
                    })
                });
            let retry_after_secs = detail("RetryInfo")
                .and_then(|d| d.get("retryDelay"))
                .and_then(Value::as_str)
                .and_then(parse_seconds);
            AiError::RateLimited {
                daily,
                retry_after_secs,
                message,
            }
        }
        500 | 502 | 503 | 504 => AiError::Overloaded { message },
        404 => AiError::Other {
            message: format!("{message} (pick another model in Settings)"),
        },
        _ => AiError::Other { message },
    }
}

/// `"17s"` or `"1.5s"` → whole seconds (rounded up).
fn parse_seconds(text: &str) -> Option<u64> {
    let seconds: f64 = text.strip_suffix('s')?.parse().ok()?;
    (seconds >= 0.0).then(|| seconds.ceil() as u64)
}

#[cfg(test)]
#[path = "../tests/gemini_tests.rs"]
mod tests;
