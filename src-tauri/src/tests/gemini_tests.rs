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

fn sse(chunks: &[Value]) -> ResponseTemplate {
    let body: String = chunks
        .iter()
        .map(|c| format!("data: {c}\r\n\r\n"))
        .collect();
    ResponseTemplate::new(200).set_body_raw(body, "text/event-stream")
}

fn question(text: &str) -> Vec<ChatMessage> {
    vec![ChatMessage {
        role: Role::User,
        text: text.into(),
        ..Default::default()
    }]
}

async fn stream(
    server: &MockServer,
    messages: &[ChatMessage],
) -> (Vec<String>, Result<AnswerEnd, AiError>) {
    let mut pieces = Vec::new();
    let result = stream_answer(
        &reqwest::Client::new(),
        &server.uri(),
        KEY,
        "gemini-x",
        "Be brief.",
        messages,
        &mut |t| pieces.push(t.to_string()),
    )
    .await;
    (pieces, result)
}

#[tokio::test]
async fn streams_the_answer_piece_by_piece() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/v1beta/models/gemini-x:streamGenerateContent"))
        .and(query_param("alt", "sse"))
        .and(header("x-goog-api-key", KEY))
        .respond_with(sse(&[
            serde_json::json!({"candidates": [{"content": {"role": "model", "parts": [
                {"text": "thinking…", "thought": true}, {"text": "Hello"}]}}]}),
            serde_json::json!({"candidates": [{"content": {"role": "model", "parts": [{"text": " world"}]},
                "finishReason": "STOP"}],
                "usageMetadata": {"promptTokenCount": 12, "candidatesTokenCount": 3, "totalTokenCount": 15}}),
        ]))
        .mount(&server)
        .await;

    let messages = vec![
        ChatMessage {
            role: Role::User,
            text: "Hi".into(),
            ..Default::default()
        },
        ChatMessage {
            role: Role::Assistant,
            text: "Hello!".into(),
            ..Default::default()
        },
        ChatMessage {
            role: Role::User,
            text: "Again".into(),
            ..Default::default()
        },
    ];
    let (pieces, result) = stream(&server, &messages).await;
    assert_eq!(pieces, ["Hello", " world"]);
    assert_eq!(
        result.unwrap(),
        AnswerEnd {
            finish_reason: Some("STOP".into()),
            input_tokens: Some(12),
            output_tokens: Some(3),
        }
    );

    let requests = server.received_requests().await.unwrap();
    assert!(!requests[0].url.as_str().contains(KEY));
    let body: Value = serde_json::from_slice(&requests[0].body).unwrap();
    assert_eq!(body["systemInstruction"]["parts"][0]["text"], "Be brief.");
    let roles: Vec<&str> = body["contents"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| c["role"].as_str().unwrap())
        .collect();
    assert_eq!(roles, ["user", "model", "user"]);
    assert_eq!(body["contents"][2]["parts"][0]["text"], "Again");
}

#[test]
fn an_empty_system_prompt_is_left_out() {
    let body = request_body("  ", &question("Hi")).unwrap();
    assert!(body.get("systemInstruction").is_none());
    assert!(body.get("generationConfig").is_none());
}

#[test]
fn a_video_goes_before_the_question_at_low_resolution() {
    let messages = [ChatMessage {
        role: Role::User,
        text: "Summarize".into(),
        video_url: Some("https://www.youtube.com/watch?v=dQw4w9WgXcQ".into()),
    }];
    let body = request_body("", &messages).unwrap();
    assert_eq!(
        body["contents"][0]["parts"],
        serde_json::json!([
            {"fileData": {"fileUri": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"}},
            {"text": "Summarize"}
        ])
    );
    assert_eq!(
        body["generationConfig"]["mediaResolution"],
        "MEDIA_RESOLUTION_LOW"
    );
}

#[test]
fn only_youtube_watch_links_are_sent_as_video() {
    for url in [
        "https://evil.example/watch?v=dQw4w9WgXcQ",
        "https://www.youtube.com/watch?v=short",
        "file:///C:/secret.mp4",
    ] {
        let messages = [ChatMessage {
            role: Role::User,
            text: "?".into(),
            video_url: Some(url.into()),
        }];
        assert!(request_body("", &messages).is_err(), "{url}");
    }
}

#[tokio::test]
async fn a_refused_question_is_reported_as_blocked() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(sse(&[
            serde_json::json!({"promptFeedback": {"blockReason": "SAFETY"}}),
        ]))
        .mount(&server)
        .await;
    let (pieces, result) = stream(&server, &question("?")).await;
    assert!(pieces.is_empty());
    assert!(matches!(result, Err(AiError::Blocked { .. })));
}

#[tokio::test]
async fn an_answer_stopped_by_the_filters_keeps_its_text_and_is_blocked() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(sse(&[
            serde_json::json!({"candidates": [{"content": {"parts": [{"text": "Part"}]}}]}),
            serde_json::json!({"candidates": [{"finishReason": "RECITATION"}]}),
        ]))
        .mount(&server)
        .await;
    let (pieces, result) = stream(&server, &question("?")).await;
    assert_eq!(pieces, ["Part"]);
    assert!(matches!(result, Err(AiError::Blocked { .. })));
}

#[tokio::test]
async fn an_error_before_the_stream_is_mapped() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(429).set_body_json(serde_json::json!({"error": {
            "code": 429, "message": "Quota exceeded", "details": [
                {"@type": "type.googleapis.com/google.rpc.QuotaFailure",
                 "violations": [{"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}]}})))
        .mount(&server)
        .await;
    let (_, result) = stream(&server, &question("?")).await;
    assert!(matches!(
        result,
        Err(AiError::RateLimited { daily: true, .. })
    ));
}

#[tokio::test]
async fn an_error_inside_the_stream_is_mapped() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(sse(&[
            serde_json::json!({"candidates": [{"content": {"parts": [{"text": "Hel"}]}}]}),
            serde_json::json!({"error": {"code": 503, "message": "The model is overloaded."}}),
        ]))
        .mount(&server)
        .await;
    let (pieces, result) = stream(&server, &question("?")).await;
    assert_eq!(pieces, ["Hel"]);
    assert_eq!(
        result,
        Err(AiError::Overloaded {
            message: "The model is overloaded.".into()
        })
    );
}

#[tokio::test]
async fn an_unknown_model_suggests_picking_another() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(
            ResponseTemplate::new(404).set_body_json(serde_json::json!({"error": {
            "code": 404, "message": "models/gemini-x is not found"}})),
        )
        .mount(&server)
        .await;
    let (_, result) = stream(&server, &question("?")).await;
    let Err(AiError::Other { message }) = result else {
        panic!("{result:?}")
    };
    assert!(message.contains("pick another model"));
}
