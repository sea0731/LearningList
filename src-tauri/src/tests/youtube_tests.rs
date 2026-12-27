use super::*;
use wiremock::matchers::{method, path, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

#[test]
fn checks_video_ids() {
    assert!(is_video_id("dQw4w9WgXcQ"));
    assert!(is_video_id("a-b_c123456"));
    assert!(!is_video_id("short"));
    assert!(!is_video_id("dQw4w9WgXcQx"));
    assert!(!is_video_id("dQw4w9WgX&Q"));
}

async fn server_answering(status: u16, body: &str) -> MockServer {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/oembed"))
        .and(query_param(
            "url",
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        ))
        .and(query_param("format", "json"))
        .respond_with(ResponseTemplate::new(status).set_body_string(body))
        .mount(&server)
        .await;
    server
}

#[tokio::test]
async fn returns_title_and_channel() {
    let server = server_answering(
        200,
        r#"{"title":"Never Gonna Give You Up","author_name":"Rick Astley","type":"video"}"#,
    )
    .await;
    let meta = fetch_meta(&reqwest::Client::new(), &server.uri(), "dQw4w9WgXcQ")
        .await
        .unwrap();
    assert_eq!(
        meta,
        VideoMeta {
            title: "Never Gonna Give You Up".into(),
            channel: "Rick Astley".into()
        }
    );
}

#[tokio::test]
async fn maps_youtube_errors() {
    for (status, expected) in [
        (404, MetaError::NotFound),
        (400, MetaError::NotFound),
        (401, MetaError::NotEmbeddable),
        (500, MetaError::Other("YouTube answered 500".into())),
    ] {
        let server = server_answering(status, "Not Found").await;
        let err = fetch_meta(&reqwest::Client::new(), &server.uri(), "dQw4w9WgXcQ")
            .await
            .unwrap_err();
        assert_eq!(err, expected, "status {status}");
    }
}

#[tokio::test]
async fn refuses_bad_ids_without_asking_youtube() {
    let err = fetch_meta(&reqwest::Client::new(), "http://127.0.0.1:9", "../etc")
        .await
        .unwrap_err();
    assert_eq!(err, MetaError::InvalidId);
}

#[tokio::test]
async fn no_connection_is_offline() {
    // Nothing listens on port 9 (discard) here
    let err = fetch_meta(&reqwest::Client::new(), "http://127.0.0.1:9", "dQw4w9WgXcQ")
        .await
        .unwrap_err();
    assert!(matches!(err, MetaError::Offline(_)), "{err:?}");
}

/// Asks the real YouTube. Not run by default (needs internet):
/// `cargo test -- --ignored real_youtube`
#[tokio::test]
#[ignore]
async fn real_youtube() {
    let meta = youtube_video_meta("M7lc1UVf-VE".into()).await.unwrap();
    assert!(!meta.title.is_empty());
    assert!(!meta.channel.is_empty());
    println!("{meta:?}");
    let err = youtube_video_meta("aaaaaaaaaaa".into()).await.unwrap_err();
    assert_eq!(err, MetaError::NotFound);
}

#[test]
fn errors_serialize_for_the_ui() {
    let json = serde_json::to_value(MetaError::Offline("timeout".into())).unwrap();
    assert_eq!(
        json,
        serde_json::json!({"kind": "offline", "message": "timeout"})
    );
    let json = serde_json::to_value(MetaError::NotFound).unwrap();
    assert_eq!(json, serde_json::json!({"kind": "notFound"}));
}
