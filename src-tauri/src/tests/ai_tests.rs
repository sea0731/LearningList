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

const NO_WAIT: RetryWaits = RetryWaits {
    max_rate_limit: Duration::ZERO,
    overloaded: Duration::ZERO,
};

fn ask_request() -> AskRequest {
    AskRequest {
        request_id: "r1".into(),
        model: "gemini-x".into(),
        system: String::new(),
        messages: vec![ChatMessage {
            role: gemini::Role::User,
            text: "Hi".into(),
            ..Default::default()
        }],
    }
}

fn answer_stream(text: &str) -> ResponseTemplate {
    let chunk = serde_json::json!({"candidates": [{"content": {"parts": [{"text": text}]},
        "finishReason": "STOP"}]});
    ResponseTemplate::new(200).set_body_raw(format!("data: {chunk}\r\n\r\n"), "text/event-stream")
}

async fn run_ask(server: &MockServer) -> (Vec<AskEvent>, Result<AnswerEnd, AiError>) {
    let mut events = Vec::new();
    let result = ask(
        &reqwest::Client::new(),
        &server.uri(),
        "key",
        &ask_request(),
        NO_WAIT,
        &mut |e| events.push(e),
    )
    .await;
    (events, result)
}

#[tokio::test]
async fn a_busy_server_is_tried_once_more() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(503).set_body_json(serde_json::json!({
            "error": {"code": 503, "message": "overloaded"}})))
        .up_to_n_times(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .respond_with(answer_stream("Hello"))
        .mount(&server)
        .await;

    let (events, result) = run_ask(&server).await;
    assert_eq!(
        events,
        [
            AskEvent::Retrying { after_secs: 0 },
            AskEvent::Text {
                text: "Hello".into()
            }
        ]
    );
    assert_eq!(result.unwrap().finish_reason.as_deref(), Some("STOP"));
}

#[tokio::test]
async fn it_gives_up_after_one_retry() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(429).set_body_json(serde_json::json!({
            "error": {"code": 429, "message": "slow down"}})))
        .mount(&server)
        .await;
    let (_, result) = run_ask(&server).await;
    assert!(matches!(
        result,
        Err(AiError::RateLimited { daily: false, .. })
    ));
    assert_eq!(server.received_requests().await.unwrap().len(), 2);
}

#[tokio::test]
async fn the_daily_limit_is_not_retried() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(429).set_body_json(serde_json::json!({"error": {
            "code": 429, "message": "Quota exceeded", "details": [
                {"@type": "type.googleapis.com/google.rpc.QuotaFailure",
                 "violations": [{"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}]}})))
        .mount(&server)
        .await;
    let (events, result) = run_ask(&server).await;
    assert!(events.is_empty());
    assert!(matches!(
        result,
        Err(AiError::RateLimited { daily: true, .. })
    ));
    assert_eq!(server.received_requests().await.unwrap().len(), 1);
}

#[test]
fn the_rate_limit_wait_is_capped() {
    let limited = |secs| AiError::RateLimited {
        daily: false,
        retry_after_secs: secs,
        message: String::new(),
    };
    let waits = RetryWaits::NORMAL;
    assert_eq!(
        retry_wait(&limited(Some(7)), waits),
        Some(Duration::from_secs(7))
    );
    assert_eq!(
        retry_wait(&limited(Some(300)), waits),
        Some(Duration::from_secs(30))
    );
    assert_eq!(
        retry_wait(&limited(None), waits),
        Some(Duration::from_secs(5))
    );
    assert_eq!(retry_wait(&AiError::NoKey, waits), None);
}

#[tokio::test]
async fn an_answer_can_be_cancelled() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(answer_stream("late").set_delay(Duration::from_secs(10)))
        .mount(&server)
        .await;

    let answers = Answers::default();
    let client = reqwest::Client::new();
    let request = ask_request();
    let uri = server.uri();
    let mut ignore = |_: AskEvent| {};
    let started = std::time::Instant::now();
    let (done, ()) = tokio::join!(
        answers.run(
            "r1",
            ask(&client, &uri, "key", &request, NO_WAIT, &mut ignore)
        ),
        async {
            tokio::time::sleep(Duration::from_millis(200)).await;
            answers.cancel("r1");
        }
    );
    assert!(done.unwrap().cancelled);
    assert!(started.elapsed() < Duration::from_secs(5));
    // Finished answers are forgotten
    assert!(answers.lock().is_empty());
}

#[test]
fn ask_events_and_results_have_the_shapes_the_ui_expects() {
    assert_eq!(
        serde_json::to_value(AskEvent::Retrying { after_secs: 3 }).unwrap(),
        serde_json::json!({"kind": "retrying", "afterSecs": 3})
    );
    assert_eq!(
        serde_json::to_value(AskDone::default()).unwrap(),
        serde_json::json!({"finishReason": null, "inputTokens": null, "outputTokens": null, "cancelled": false})
    );
    let request: AskRequest = serde_json::from_value(serde_json::json!({
        "requestId": "a", "model": "m", "messages": [{"role": "assistant", "text": "x"}]
    }))
    .unwrap();
    assert_eq!(request.messages[0].role, gemini::Role::Assistant);
}
