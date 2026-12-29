use super::*;
use wiremock::matchers::{header, method, path, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

const KEY: &str = "AIzaTEST-key-1234";

fn model(name: &str, methods: &[&str]) -> Value {
    serde_json::json!({
        "name": format!("models/{name}"),
        "displayName": name.to_uppercase(),
        "inputTokenLimit": 1_048_576,
        "outputTokenLimit": 65_536,
        "supportedGenerationMethods": methods,
    })
}

#[tokio::test]
async fn lists_models_that_can_answer_over_all_pages() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/v1beta/models"))
        .and(header("x-goog-api-key", KEY))
        .and(query_param("pageToken", "p2"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "models": [model("gemini-pro-x", &["generateContent"])],
        })))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/v1beta/models"))
        .and(header("x-goog-api-key", KEY))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "models": [
                model("gemini-flash-x", &["generateContent", "countTokens"]),
                model("text-embedding-x", &["embedContent"]),
            ],
            "nextPageToken": "p2",
        })))
        .mount(&server)
        .await;

    let models = list_models(&reqwest::Client::new(), &server.uri(), KEY)
        .await
        .unwrap();
    let ids: Vec<&str> = models.iter().map(|m| m.id.as_str()).collect();
    assert_eq!(ids, ["gemini-flash-x", "gemini-pro-x"]);
    assert_eq!(models[0].display_name, "GEMINI-FLASH-X");
    assert_eq!(models[0].input_token_limit, Some(1_048_576));

    // The key travels in the header only, never in the URL
    for request in server.received_requests().await.unwrap() {
        assert!(!request.url.as_str().contains(KEY));
    }
}

#[tokio::test]
async fn a_wrong_key_is_reported_as_such() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/v1beta/models"))
        .respond_with(ResponseTemplate::new(400).set_body_json(serde_json::json!({
            "error": {
                "code": 400,
                "message": "API key not valid. Please pass a valid API key.",
                "status": "INVALID_ARGUMENT",
                "details": [{
                    "@type": "type.googleapis.com/google.rpc.ErrorInfo",
                    "reason": "API_KEY_INVALID",
                    "domain": "googleapis.com",
                }],
            }
        })))
        .mount(&server)
        .await;

    let err = list_models(&reqwest::Client::new(), &server.uri(), "wrong")
        .await
        .unwrap_err();
    assert_eq!(
        err,
        AiError::InvalidKey {
            message: "API key not valid. Please pass a valid API key.".into()
        }
    );
}

#[tokio::test]
async fn no_server_means_offline() {
    // Nothing listens on port 9 (discard) on a normal PC
    let err = list_models(&reqwest::Client::new(), "http://127.0.0.1:9", KEY)
        .await
        .unwrap_err();
    assert!(matches!(err, AiError::Offline { .. }), "{err:?}");
}

#[test]
fn maps_limits_and_other_errors() {
    let daily = r#"{"error": {"code": 429, "message": "Quota exceeded", "status": "RESOURCE_EXHAUSTED",
        "details": [
          {"@type": "type.googleapis.com/google.rpc.QuotaFailure",
           "violations": [{"quotaMetric": "generativelanguage.googleapis.com/generate_content_free_tier_requests",
                           "quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]},
          {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": "41s"}]}}"#;
    assert_eq!(
        error_from_response(429, daily),
        AiError::RateLimited {
            daily: true,
            retry_after_secs: Some(41),
            message: "Quota exceeded".into()
        }
    );

    let per_minute = r#"{"error": {"code": 429, "message": "Slow down", "details": [
          {"@type": "type.googleapis.com/google.rpc.QuotaFailure",
           "violations": [{"quotaId": "GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}]},
          {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": "2.5s"}]}}"#;
    assert_eq!(
        error_from_response(429, per_minute),
        AiError::RateLimited {
            daily: false,
            retry_after_secs: Some(3),
            message: "Slow down".into()
        }
    );

    assert_eq!(
        error_from_response(503, r#"{"error": {"message": "The model is overloaded."}}"#),
        AiError::Overloaded {
            message: "The model is overloaded.".into()
        }
    );
    assert_eq!(
        error_from_response(403, r#"{"error": {"message": "Permission denied"}}"#),
        AiError::InvalidKey {
            message: "Permission denied".into()
        }
    );
    // Not JSON at all
    assert_eq!(
        error_from_response(418, "teapot"),
        AiError::Other {
            message: "Gemini answered 418".into()
        }
    );
}

#[test]
fn reads_retry_delays() {
    assert_eq!(parse_seconds("17s"), Some(17));
    assert_eq!(parse_seconds("0.2s"), Some(1));
    assert_eq!(parse_seconds("17"), None);
    assert_eq!(parse_seconds("-1s"), None);
}
