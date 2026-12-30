//! Changes: offered only when the app allows them, and handed to the app (never written here).

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use learninglist_mcp::bridge;
use learninglist_mcp::db::{Problem, Store, WRITES_SETTING};
use learninglist_mcp::server::{LearningList, Sender};
use rmcp::{
    RoleClient, ServiceExt,
    model::{CallToolRequestParams, CallToolResult, ContentBlock},
    service::RunningService,
};
use rusqlite::Connection;
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

/// A database made with the app's migrations (only what these tests need).
fn make_db(dir: &Path) -> PathBuf {
    let path = dir.join("learninglist.db");
    let conn = Connection::open(&path).unwrap();
    conn.execute_batch(
        "CREATE TABLE _sqlx_migrations (version BIGINT PRIMARY KEY, description TEXT NOT NULL,
           installed_on TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, success BOOLEAN NOT NULL,
           checksum BLOB NOT NULL, execution_time BIGINT NOT NULL);",
    )
    .unwrap();
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src-tauri/migrations");
    let mut files: Vec<PathBuf> = std::fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .collect();
    files.sort();
    for file in files {
        conn.execute_batch(&std::fs::read_to_string(&file).unwrap())
            .unwrap();
        let version: i64 = file.file_name().unwrap().to_string_lossy()[..4]
            .parse()
            .unwrap();
        conn.execute(
            "INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time)
             VALUES (?1, 'm', 1, x'00', 0)",
            [version],
        )
        .unwrap();
    }
    path
}

fn allow_writes(path: &Path, on: bool) {
    Connection::open(path)
        .unwrap()
        .execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT (key) DO UPDATE SET value = excluded.value",
            [WRITES_SETTING, if on { "on" } else { "off" }],
        )
        .unwrap();
}

type Sent = Arc<Mutex<Vec<(String, Value)>>>;

/// A sender that records what it would hand to the app and answers `answer`.
fn fake_app(answer: Result<&'static str, &'static str>) -> (Sender, Sent) {
    let sent: Sent = Arc::default();
    let log = sent.clone();
    let sender: Sender = Arc::new(move |tool, args| {
        log.lock().unwrap().push((tool.to_string(), args));
        Box::pin(async move { answer.map(String::from).map_err(|e| Problem(e.into())) })
    });
    (sender, sent)
}

async fn connect(server: LearningList) -> RunningService<RoleClient, ()> {
    let (server_io, client_io) = tokio::io::duplex(64 * 1024);
    tokio::spawn(async move {
        if let Ok(running) = server.serve(server_io).await {
            let _ = running.waiting().await;
        }
    });
    ().serve(client_io).await.unwrap()
}

async fn tool_names(client: &RunningService<RoleClient, ()>) -> Vec<String> {
    let mut names: Vec<String> = client
        .list_all_tools()
        .await
        .unwrap()
        .iter()
        .map(|t| t.name.to_string())
        .collect();
    names.sort();
    names
}

async fn call(
    client: &RunningService<RoleClient, ()>,
    tool: &'static str,
    args: Value,
) -> CallToolResult {
    client
        .call_tool(
            CallToolRequestParams::new(tool).with_arguments(args.as_object().unwrap().clone()),
        )
        .await
        .unwrap()
}

fn text(result: &CallToolResult) -> String {
    result
        .content
        .iter()
        .filter_map(|c: &ContentBlock| c.as_text().map(|t| t.text.clone()))
        .collect()
}

#[tokio::test]
async fn changes_are_offered_only_when_the_app_allows_them() {
    let dir = tempfile::tempdir().unwrap();
    let path = make_db(dir.path());
    let (sender, sent) = fake_app(Ok("Added"));
    let client = connect(LearningList::with_sender(Store::new(&path), sender)).await;

    // Off by default: not listed, and refused when called anyway
    assert!(
        !tool_names(&client)
            .await
            .contains(&"append_to_note".to_string())
    );
    let refused = client
        .call_tool(
            CallToolRequestParams::new("mark_done")
                .with_arguments(json!({ "video_id": "v" }).as_object().unwrap().clone()),
        )
        .await;
    assert!(refused.is_err());

    // Turned on in the app's Settings: from the next request on
    allow_writes(&path, true);
    let names = tool_names(&client).await;
    for name in ["add_video", "append_to_note", "mark_done"] {
        assert!(names.contains(&name.to_string()), "{names:?}");
    }
    let tools = client.list_all_tools().await.unwrap();
    let append = tools.iter().find(|t| t.name == "append_to_note").unwrap();
    let hints = append.annotations.as_ref().unwrap();
    assert_eq!(
        (hints.read_only_hint, hints.destructive_hint),
        (Some(false), Some(false))
    );

    allow_writes(&path, false);
    assert_eq!(tool_names(&client).await.len(), 5);
    assert!(sent.lock().unwrap().is_empty());
    client.cancel().await.unwrap();
}

#[tokio::test]
async fn hands_changes_to_the_app() {
    let dir = tempfile::tempdir().unwrap();
    let path = make_db(dir.path());
    allow_writes(&path, true);
    let (sender, sent) = fake_app(Ok("Added 2 lines to “Ownership”."));
    let client = connect(LearningList::with_sender(Store::new(&path), sender)).await;

    let added = call(
        &client,
        "append_to_note",
        json!({ "video_id": "v1", "text": "  ## Quiz\n- one  " }),
    )
    .await;
    assert_ne!(added.is_error, Some(true));
    assert_eq!(text(&added), "Added 2 lines to “Ownership”.");

    call(&client, "mark_done", json!({ "video_id": "v1" })).await;
    call(
        &client,
        "mark_done",
        json!({ "video_id": "v1", "done": false }),
    )
    .await;
    call(
        &client,
        "add_video",
        json!({ "lesson_id": "l1", "youtube_url": " https://youtu.be/abcdefghijk " }),
    )
    .await;

    // Nothing to add: refused before the app is asked
    let empty = call(
        &client,
        "append_to_note",
        json!({ "video_id": "v1", "text": "  " }),
    )
    .await;
    assert_eq!(empty.is_error, Some(true));
    let long = "x".repeat(20_001);
    assert_eq!(
        call(
            &client,
            "append_to_note",
            json!({ "video_id": "v1", "text": long })
        )
        .await
        .is_error,
        Some(true)
    );

    assert_eq!(
        *sent.lock().unwrap(),
        [
            (
                "append_to_note".to_string(),
                json!({ "video_id": "v1", "text": "## Quiz\n- one" })
            ),
            (
                "mark_done".to_string(),
                json!({ "video_id": "v1", "done": true })
            ),
            (
                "mark_done".to_string(),
                json!({ "video_id": "v1", "done": false })
            ),
            (
                "add_video".to_string(),
                json!({ "lesson_id": "l1", "youtube_url": "https://youtu.be/abcdefghijk" })
            ),
        ]
    );
    client.cancel().await.unwrap();
}

#[tokio::test]
async fn says_why_the_app_refused() {
    let dir = tempfile::tempdir().unwrap();
    let path = make_db(dir.path());
    allow_writes(&path, true);
    let (sender, _) = fake_app(Err("No video with id v9."));
    let client = connect(LearningList::with_sender(Store::new(&path), sender)).await;
    let result = call(&client, "mark_done", json!({ "video_id": "v9" })).await;
    assert_eq!(result.is_error, Some(true));
    assert_eq!(text(&result), "No video with id v9.");
    client.cancel().await.unwrap();
}

#[tokio::test]
async fn talks_to_the_app_one_line_each_way() {
    let (client, app) = tokio::io::duplex(4096);
    let app_side = tokio::spawn(async move {
        let (read, mut write) = tokio::io::split(app);
        let mut line = String::new();
        BufReader::new(read).read_line(&mut line).await.unwrap();
        let request: Value = serde_json::from_str(&line).unwrap();
        assert_eq!(
            request,
            json!({ "tool": "mark_done", "args": { "video_id": "v1" } })
        );
        write
            .write_all(b"{\"ok\":false,\"message\":\"Changes are turned off\"}\n")
            .await
            .unwrap();
    });
    let answer = bridge::exchange(client, "mark_done", &json!({ "video_id": "v1" })).await;
    assert_eq!(answer.unwrap_err().0, "Changes are turned off");
    app_side.await.unwrap();
}

#[test]
fn uses_the_apps_pipe_name() {
    let app = include_str!("../../src-tauri/src/mcp_bridge.rs");
    assert!(
        app.contains(&format!(
            "pub const PIPE_PREFIX: &str = r\"{}\";",
            bridge::PIPE_PREFIX
        )),
        "the pipe name differs from src-tauri/src/mcp_bridge.rs"
    );
}

#[cfg(windows)]
#[tokio::test]
async fn works_over_a_real_named_pipe() {
    use tokio::net::windows::named_pipe::{ClientOptions, ServerOptions};
    let name = format!(r"\\.\pipe\learninglist-mcp-test-{}", std::process::id());
    let server = ServerOptions::new()
        .first_pipe_instance(true)
        .create(&name)
        .unwrap();
    let app_side = tokio::spawn(async move {
        server.connect().await.unwrap();
        let (read, mut write) = tokio::io::split(server);
        let mut line = String::new();
        BufReader::new(read).read_line(&mut line).await.unwrap();
        write
            .write_all(b"{\"ok\":true,\"message\":\"Marked done\"}\n")
            .await
            .unwrap();
    });
    let pipe = ClientOptions::new().open(&name).unwrap();
    let answer = bridge::exchange(pipe, "mark_done", &json!({ "video_id": "v1" })).await;
    assert_eq!(answer.unwrap(), "Marked done");
    app_side.await.unwrap();
}
