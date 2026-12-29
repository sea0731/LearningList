use super::*;
use crate::secrets::MemoryStore;
use wiremock::matchers::{body_json, header, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

const TOKEN: &str = "HMD-TEST-TOKEN-1234";

fn note_json(id: &str, content: &str) -> Value {
    serde_json::json!({
        "id": id,
        "title": "Rust notes",
        "tags": ["rust"],
        "createdAt": 1_700_000_000_000_i64,
        "lastChangedAt": 1_700_000_500_000_i64,
        "publishLink": format!("https://hackmd.io/@me/{id}"),
        "readPermission": "owner",
        "content": content,
    })
}

async fn client_for(server: &MockServer) -> Client {
    Client::new(&server.uri(), TOKEN).unwrap()
}

#[tokio::test]
async fn reads_the_account_with_the_token_in_the_header() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/me"))
        .and(header("authorization", format!("Bearer {TOKEN}").as_str()))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "id": "u1", "name": "Sea", "email": "x@example.com", "userPath": "sea",
            "photo": "https://example.com/p.png", "teams": []
        })))
        .mount(&server)
        .await;

    let user = client_for(&server).await.me().await.unwrap();
    assert_eq!(
        user,
        HackmdUser {
            name: "Sea".into(),
            user_path: Some("sea".into())
        }
    );
    let request = &server.received_requests().await.unwrap()[0];
    assert!(!request.url.as_str().contains(TOKEN));
}

#[tokio::test]
async fn lists_gets_creates_and_updates_notes() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/notes"))
        .respond_with(
            ResponseTemplate::new(200).set_body_json(serde_json::json!([note_json("n1", "")])),
        )
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/notes/n1"))
        .respond_with(ResponseTemplate::new(200).set_body_json(note_json("n1", "# Rust\nText")))
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/notes"))
        .and(body_json(serde_json::json!({
            "content": "# New", "readPermission": "owner", "writePermission": "owner",
            "commentPermission": "disabled"
        })))
        .respond_with(ResponseTemplate::new(201).set_body_json(note_json("n2", "# New")))
        .mount(&server)
        .await;
    Mock::given(method("PATCH"))
        .and(path("/notes/n1"))
        .and(body_json(serde_json::json!({ "content": "changed" })))
        .respond_with(ResponseTemplate::new(202))
        .mount(&server)
        .await;

    let client = client_for(&server).await;
    let list = client.list_notes().await.unwrap();
    assert_eq!(list[0].id, "n1");
    assert_eq!(list[0].last_changed_at, Some(1_700_000_500_000));

    let note = client.get_note("n1").await.unwrap();
    assert_eq!(note.content, "# Rust\nText");
    assert_eq!(note.summary.title, "Rust notes");

    let created = client.create_note("# New").await.unwrap();
    assert_eq!(created.summary.id, "n2");

    client.update_note("n1", "changed").await.unwrap();
}

#[tokio::test]
async fn maps_errors() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/me"))
        .respond_with(
            ResponseTemplate::new(401).set_body_json(serde_json::json!({"error": "Unauthorized"})),
        )
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/notes/gone"))
        .respond_with(ResponseTemplate::new(404).set_body_string("Not Found"))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/notes"))
        .respond_with(
            ResponseTemplate::new(429)
                .set_body_json(serde_json::json!({"message": "Too many requests"})),
        )
        .mount(&server)
        .await;

    let client = client_for(&server).await;
    assert_eq!(
        client.me().await,
        Err(HackmdError::InvalidToken {
            message: "Unauthorized".into()
        })
    );
    assert!(matches!(
        client.get_note("gone").await,
        Err(HackmdError::NotFound { .. })
    ));
    assert_eq!(
        client.list_notes().await,
        Err(HackmdError::RateLimited {
            message: "Too many requests".into()
        })
    );
}

#[tokio::test]
async fn odd_note_ids_never_reach_the_url() {
    let server = MockServer::start().await;
    let client = client_for(&server).await;
    for id in ["", "../me", "a/b", "x?y=1"] {
        assert!(matches!(
            client.get_note(id).await,
            Err(HackmdError::NotFound { .. })
        ));
    }
    assert!(server.received_requests().await.unwrap().is_empty());
}

#[tokio::test]
async fn no_server_means_offline() {
    // Nothing listens on port 9 (discard)
    let client = Client::new("http://127.0.0.1:9", TOKEN).unwrap();
    assert!(matches!(
        client.me().await,
        Err(HackmdError::Offline { .. })
    ));
}

#[tokio::test]
async fn a_checked_token_is_saved_and_a_wrong_one_is_not() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/me"))
        .and(header("authorization", "Bearer good"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({"name": "Sea"})))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/me"))
        .respond_with(ResponseTemplate::new(401))
        .mount(&server)
        .await;
    let secrets = Secrets(Box::new(MemoryStore::default()));

    assert!(matches!(
        connect(&secrets, &server.uri(), "bad").await,
        Err(HackmdError::InvalidToken { .. })
    ));
    assert_eq!(saved_token(&secrets), Err(HackmdError::NoToken));

    let user = connect(&secrets, &server.uri(), "  good \n").await.unwrap();
    assert_eq!(user.name, "Sea");
    assert_eq!(saved_token(&secrets).unwrap(), "good");
}

#[test]
fn errors_serialize_for_the_ui() {
    assert_eq!(
        serde_json::to_value(HackmdError::NoToken).unwrap(),
        serde_json::json!({"kind": "noToken"})
    );
    assert_eq!(
        serde_json::to_value(HackmdError::InvalidToken {
            message: "x".into()
        })
        .unwrap(),
        serde_json::json!({"kind": "invalidToken", "message": "x"})
    );
}
