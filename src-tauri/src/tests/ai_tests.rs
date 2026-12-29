use super::*;
use crate::secrets::MemoryStore;
use wiremock::matchers::{header, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

fn memory_secrets() -> Secrets {
    Secrets(Box::new(MemoryStore::default()))
}

async fn gemini_accepting(key: &str) -> MockServer {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/v1beta/models"))
        .and(header("x-goog-api-key", key))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({ "models": [] })))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/v1beta/models"))
        .respond_with(ResponseTemplate::new(400).set_body_json(serde_json::json!({
            "error": {"message": "API key not valid.", "details": [
                {"@type": "type.googleapis.com/google.rpc.ErrorInfo", "reason": "API_KEY_INVALID"}]}
        })))
        .mount(&server)
        .await;
    server
}

#[tokio::test]
async fn a_checked_key_is_saved_and_only_its_end_is_shown() {
    let server = gemini_accepting("AIza-good-key-9876").await;
    let secrets = memory_secrets();
    assert_eq!(
        key_status(&secrets).unwrap(),
        KeyStatus {
            set: false,
            last4: None
        }
    );

    // Spaces around a pasted key are ignored
    let status = save_key(&secrets, &server.uri(), "  AIza-good-key-9876\n")
        .await
        .unwrap();
    assert_eq!(
        status,
        KeyStatus {
            set: true,
            last4: Some("9876".into())
        }
    );
    assert_eq!(saved_key(&secrets).unwrap(), "AIza-good-key-9876");
}

#[tokio::test]
async fn a_wrong_key_is_not_saved() {
    let server = gemini_accepting("AIza-good-key-9876").await;
    let secrets = memory_secrets();

    let err = save_key(&secrets, &server.uri(), "AIza-wrong")
        .await
        .unwrap_err();
    assert!(matches!(err, AiError::InvalidKey { .. }));
    assert_eq!(saved_key(&secrets).unwrap_err(), AiError::NoKey);

    let err = save_key(&secrets, &server.uri(), "   ").await.unwrap_err();
    assert!(matches!(err, AiError::InvalidKey { .. }));
}

#[test]
fn errors_serialize_for_the_ui() {
    let json = serde_json::to_value(AiError::RateLimited {
        daily: true,
        retry_after_secs: Some(5),
        message: "m".into(),
    })
    .unwrap();
    assert_eq!(
        json,
        serde_json::json!({"kind": "rateLimited", "daily": true, "retryAfterSecs": 5, "message": "m"})
    );
    assert_eq!(
        serde_json::to_value(AiError::NoKey).unwrap(),
        serde_json::json!({"kind": "noKey"})
    );
}
