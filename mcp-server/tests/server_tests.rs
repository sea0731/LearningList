//! Tests against a database made with the app's own migrations (`src-tauri/migrations/`).

use std::path::{Path, PathBuf};

use learninglist_mcp::db::{self, SCHEMA_VERSION, Store};
use learninglist_mcp::server::LearningList;
use rmcp::{
    ServiceExt,
    model::{CallToolRequestParams, ContentBlock},
};
use rusqlite::{Connection, params};
use serde_json::{Value, json};

/// The app's migrations, oldest first.
fn migrations() -> Vec<(i64, String)> {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src-tauri/migrations");
    let mut files: Vec<PathBuf> = std::fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().is_some_and(|e| e == "sql"))
        .collect();
    files.sort();
    files
        .iter()
        .map(|p| {
            let name = p.file_name().unwrap().to_string_lossy();
            let version: i64 = name[..4].parse().unwrap();
            (version, std::fs::read_to_string(p).unwrap())
        })
        .collect()
}

/// A database like the app's (WAL, migrations recorded the way sqlx does), up to `version`.
fn make_db(dir: &Path, version: i64) -> PathBuf {
    let path = dir.join("learninglist.db");
    let conn = Connection::open(&path).unwrap();
    conn.pragma_update(None, "journal_mode", "WAL").unwrap();
    conn.execute_batch(
        "CREATE TABLE _sqlx_migrations (version BIGINT PRIMARY KEY, description TEXT NOT NULL,
           installed_on TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, success BOOLEAN NOT NULL,
           checksum BLOB NOT NULL, execution_time BIGINT NOT NULL);",
    )
    .unwrap();
    for (v, sql) in migrations().into_iter().filter(|(v, _)| *v <= version) {
        conn.execute_batch(&sql).unwrap();
        conn.execute(
            "INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time)
             VALUES (?1, 'm', 1, x'00', 0)",
            [v],
        )
        .unwrap();
    }
    path
}

const T: &str = "2026-12-01T10:00:00.000Z";

fn lesson(conn: &Connection, id: &str, title: &str, opened: Option<&str>) {
    conn.execute(
        "INSERT INTO lessons (id, title, description, last_opened_at, created_at, updated_at)
         VALUES (?1, ?2, 'About it', ?3, ?4, ?4)",
        params![id, title, opened, T],
    )
    .unwrap();
}

fn video(conn: &Connection, id: &str, lesson: &str, pos: i64, title: &str, note: &str, done: bool) {
    conn.execute(
        "INSERT INTO lesson_items (id, lesson_id, position, youtube_video_id, video_title, channel,
           meta_fetched, note_markdown, done, last_position, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 'Chan', 1, ?6, ?7, 42.5, ?8, ?8)",
        params![
            id,
            lesson,
            pos,
            format!("{id:x<11}"),
            title,
            note,
            done as i64,
            T
        ],
    )
    .unwrap();
}

/// Two lessons, three videos, and some days in the study log.
fn sample(dir: &Path) -> PathBuf {
    let path = make_db(dir, SCHEMA_VERSION);
    let conn = Connection::open(&path).unwrap();
    lesson(&conn, "rust", "Rust", Some("2026-12-20T00:00:00Z"));
    lesson(&conn, "go", "Go", None);
    video(
        &conn,
        "own",
        "rust",
        0,
        "Ownership",
        "# Ownership\n\nThe Borrow checker keeps references valid.",
        true,
    );
    video(
        &conn,
        "life",
        "rust",
        1,
        "Lifetimes",
        "Lifetimes name how long a borrow lasts.",
        false,
    );
    video(
        &conn,
        "gor",
        "go",
        0,
        "Goroutines",
        "Cheap threads, go fn().",
        false,
    );
    conn.execute_batch(
        "INSERT INTO study_log (day, lesson_item_id, watched_seconds, note_edits, questions, finished)
         VALUES ('2026-12-01', 'own', 600, 2, 1, 1), ('2026-12-01', 'gor', 120, 0, 0, 0),
                ('2026-12-03', 'life', 300, 1, 0, 0), ('2026-12-04', 'life', 0, 0, 0, 0),
                ('2026-11-30', 'gor', 60, 0, 0, 0);",
    )
    .unwrap();
    path
}

#[test]
fn knows_every_migration_of_the_app() {
    let last = migrations().last().unwrap().0;
    assert_eq!(
        SCHEMA_VERSION, last,
        "a migration was added to the app: update SCHEMA_VERSION and the queries"
    );
}

#[test]
fn says_when_there_is_no_database_or_its_version_differs() {
    let dir = tempfile::tempdir().unwrap();
    let missing = Store::new(dir.path().join("nothing.db"))
        .open()
        .unwrap_err();
    assert!(
        missing.0.contains("Open the LearningList app once"),
        "{missing}"
    );

    let old_dir = tempfile::tempdir().unwrap();
    let old = Store::new(make_db(old_dir.path(), SCHEMA_VERSION - 1))
        .open()
        .unwrap_err();
    assert!(old.0.contains("older LearningList"), "{old}");

    let new_dir = tempfile::tempdir().unwrap();
    let path = make_db(new_dir.path(), SCHEMA_VERSION);
    Connection::open(&path)
        .unwrap()
        .execute(
            "INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time)
             VALUES (?1, 'later', 1, x'00', 0)",
            [SCHEMA_VERSION + 1],
        )
        .unwrap();
    let newer = Store::new(&path).open().unwrap_err();
    assert!(newer.0.contains("Update the MCP server"), "{newer}");
}

#[test]
fn never_writes() {
    let dir = tempfile::tempdir().unwrap();
    let conn = Store::new(sample(dir.path())).open().unwrap();
    let err = conn.execute("DELETE FROM lessons", []).unwrap_err();
    assert!(err.to_string().contains("readonly"), "{err}");
}

#[test]
fn reads_lessons_and_notes() {
    let dir = tempfile::tempdir().unwrap();
    let conn = Store::new(sample(dir.path())).open().unwrap();

    let lessons = db::list_lessons(&conn).unwrap();
    assert_eq!(
        lessons.iter().map(|l| l.title.as_str()).collect::<Vec<_>>(),
        ["Rust", "Go"]
    );
    assert_eq!((lessons[0].videos, lessons[0].videos_done), (2, 1));

    let rust = db::get_lesson(&conn, "rust").unwrap();
    let titles: Vec<_> = rust.videos_list.iter().map(|v| v.title.as_str()).collect();
    assert_eq!(titles, ["Ownership", "Lifetimes"]);
    assert!(rust.videos_list[0].done);
    assert_eq!(
        rust.videos_list[1].youtube_url,
        "https://www.youtube.com/watch?v=lifexxxxxxx"
    );
    assert_eq!(rust.videos_list[1].left_at_seconds, 42.5);
    assert!(
        db::get_lesson(&conn, "nope")
            .unwrap_err()
            .0
            .contains("list_lessons")
    );

    let note = db::get_note(&conn, "life").unwrap();
    assert_eq!(note.lesson_title, "Rust");
    assert_eq!(note.markdown, "Lifetimes name how long a borrow lasts.");
    assert!(db::get_note(&conn, "nope").is_err());
}

#[test]
fn searches_like_the_search_page() {
    let dir = tempfile::tempdir().unwrap();
    let conn = Store::new(sample(dir.path())).open().unwrap();
    let ids = |q: &str| -> Vec<String> {
        db::search_notes(&conn, q)
            .unwrap()
            .into_iter()
            .map(|h| h.video_id)
            .collect()
    };

    // Any case, any part of a word; all words needed
    let mut both = ids("BORROW");
    both.sort();
    assert_eq!(both, ["life", "own"]);
    assert_eq!(ids("borrow lasts"), ["life"]);
    // Words under 3 characters use LIKE; `_` and `%` mean themselves
    assert_eq!(ids("go fn"), ["gor"]);
    assert!(ids("%").is_empty());
    // FTS syntax is just text
    assert!(ids("borrow OR goroutines").is_empty());
    assert!(ids("   ").is_empty());

    let hit = &db::search_notes(&conn, "checker").unwrap()[0];
    assert_eq!(hit.lesson_title, "Rust");
    assert!(hit.snippet.contains("Borrow checker"), "{}", hit.snippet);
}

#[test]
fn snippets_are_cut_around_the_word() {
    let long = format!("{} needle {}", "a ".repeat(100), "b ".repeat(100));
    let s = db::snippet(&long, &["needle".into()]);
    assert!(
        s.starts_with('…') && s.ends_with('…') && s.contains("needle"),
        "{s}"
    );
    assert_eq!(
        db::snippet("Ünïcode Wörds", &["wörds".into()]),
        "Ünïcode Wörds"
    );
    assert_eq!(db::snippet("nothing here", &["zzz".into()]), "");
}

#[test]
fn reads_the_study_log_by_day() {
    let dir = tempfile::tempdir().unwrap();
    let conn = Store::new(sample(dir.path())).open().unwrap();
    let days = db::study_log(&conn, "2026-12-01", "2026-12-31").unwrap();
    // 30 Nov is before the range; 4 Dec only has a row of zeros
    assert_eq!(
        days.iter().map(|d| d.day.as_str()).collect::<Vec<_>>(),
        ["2026-12-01", "2026-12-03"]
    );
    assert_eq!(days[0].watched_seconds, 720);
    assert_eq!(days[0].videos[0].lesson_title, "Go");
    assert!(days[0].videos[1].finished);
    assert_eq!(days[0].videos[1].questions, 1);

    assert!(
        db::study_log(&conn, "1.12.2026", "2026-12-31")
            .unwrap_err()
            .0
            .contains("YYYY-MM-DD")
    );
    assert!(db::study_log(&conn, "2026-12-31", "2026-12-01").is_err());
    assert!(
        db::study_log(&conn, "2025-01-01", "2026-12-31")
            .unwrap_err()
            .0
            .contains("366")
    );
}

/// The text of a tool's answer.
fn text(content: &[ContentBlock]) -> String {
    content
        .iter()
        .filter_map(|c| c.as_text().map(|t| t.text.clone()))
        .collect()
}

#[tokio::test]
async fn answers_a_client_over_mcp() -> anyhow::Result<()> {
    let dir = tempfile::tempdir()?;
    let server = LearningList::new(Store::new(sample(dir.path())));
    let (server_io, client_io) = tokio::io::duplex(64 * 1024);
    let running = tokio::spawn(async move {
        server.serve(server_io).await?.waiting().await?;
        anyhow::Ok(())
    });
    let client = ().serve(client_io).await?;

    let info = client.peer_info().unwrap();
    assert_eq!(info.server_info.as_ref().unwrap().name, "learninglist");
    let tools = client.list_all_tools().await?;
    let mut names: Vec<_> = tools.iter().map(|t| t.name.to_string()).collect();
    names.sort();
    assert_eq!(
        names,
        [
            "get_lesson",
            "get_note",
            "get_study_log",
            "list_lessons",
            "search_notes"
        ]
    );
    assert!(
        tools
            .iter()
            .all(|t| t.annotations.as_ref().unwrap().read_only_hint == Some(true))
    );

    let found = client
        .call_tool(
            CallToolRequestParams::new("search_notes")
                .with_arguments(json!({ "query": "borrow" }).as_object().unwrap().clone()),
        )
        .await?;
    assert_ne!(found.is_error, Some(true));
    let hits: Value = serde_json::from_str(&text(&found.content))?;
    assert_eq!(hits.as_array().unwrap().len(), 2);

    let missing = client
        .call_tool(
            CallToolRequestParams::new("get_note")
                .with_arguments(json!({ "video_id": "nope" }).as_object().unwrap().clone()),
        )
        .await?;
    assert_eq!(missing.is_error, Some(true));
    assert!(text(&missing.content).contains("No video with id nope"));

    client.cancel().await?;
    running.await??;
    Ok(())
}
