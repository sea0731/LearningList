//! YouTube oEmbed: a video's title and channel, without an API key.
//! <https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=ID&format=json>

use serde::{Deserialize, Serialize};

const OEMBED_BASE: &str = "https://www.youtube.com";

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VideoMeta {
    pub title: String,
    pub channel: String,
}

/// Why the title couldn't be fetched. The UI decides what to do: `NotFound` and
/// `NotEmbeddable` mean the video can't be used; `Offline` means try again later.
#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
pub enum MetaError {
    InvalidId,
    NotFound,
    NotEmbeddable,
    Offline(String),
    Other(String),
}

#[derive(Deserialize)]
struct OEmbed {
    title: String,
    author_name: String,
}

/// A video id is 11 characters: letters, digits, `-` and `_`.
pub fn is_video_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

#[tauri::command]
pub async fn youtube_video_meta(video_id: String) -> Result<VideoMeta, MetaError> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| MetaError::Other(e.to_string()))?;
    fetch_meta(&client, OEMBED_BASE, &video_id).await
}

async fn fetch_meta(
    client: &reqwest::Client,
    base: &str,
    video_id: &str,
) -> Result<VideoMeta, MetaError> {
    if !is_video_id(video_id) {
        return Err(MetaError::InvalidId);
    }
    let video_url = format!("https://www.youtube.com/watch?v={video_id}");
    let response = client
        .get(format!("{base}/oembed"))
        .query(&[("url", video_url.as_str()), ("format", "json")])
        .send()
        .await
        .map_err(|e| {
            if e.is_connect() || e.is_timeout() {
                MetaError::Offline(e.to_string())
            } else {
                MetaError::Other(e.to_string())
            }
        })?;

    match response.status().as_u16() {
        200 => {
            let body: OEmbed = response
                .json()
                .await
                .map_err(|e| MetaError::Other(format!("unexpected answer: {e}")))?;
            Ok(VideoMeta {
                title: body.title,
                channel: body.author_name,
            })
        }
        // oEmbed answers 401 when the owner turned off embedding
        401 | 403 => Err(MetaError::NotEmbeddable),
        400 | 404 => Err(MetaError::NotFound),
        code => Err(MetaError::Other(format!("YouTube answered {code}"))),
    }
}

#[cfg(test)]
#[path = "tests/youtube_tests.rs"]
mod tests;
