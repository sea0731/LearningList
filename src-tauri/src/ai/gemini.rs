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
