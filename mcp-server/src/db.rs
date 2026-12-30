//! Reading the app's SQLite database. Read-only: this program never changes it.
//!
//! The database is opened again for every request, so a restore or a first start of the app
//! while a client is connected is picked up, and the file is never kept locked.

use std::path::{Path, PathBuf};

use rusqlite::{Connection, OpenFlags, params};
use serde::Serialize;

/// The app's last migration this server knows (`src-tauri/migrations/`). A test checks it.
pub const SCHEMA_VERSION: i64 = 8;

/// At most this many search results, like the Search page.
const SEARCH_LIMIT: usize = 50;
/// The trigram index needs 3+ characters; shorter words are looked up with LIKE.
const MIN_INDEXED: usize = 3;
/// Longest range `study_log` returns, in days.
pub const MAX_LOG_DAYS: i64 = 366;

/// Where the app keeps its database: `%APPDATA%\com.sea0731.learninglist\learninglist.db`.
/// `LEARNINGLIST_DB` points somewhere else (tests, a copy).
pub fn default_path() -> Option<PathBuf> {
    if let Some(path) = std::env::var_os("LEARNINGLIST_DB") {
        return Some(PathBuf::from(path));
    }
    let appdata = std::env::var_os("APPDATA")?;
    Some(
        PathBuf::from(appdata)
            .join("com.sea0731.learninglist")
            .join("learninglist.db"),
    )
}

/// Something the user can fix, said plainly (sent to the client as the tool's answer).
#[derive(Debug)]
pub struct Problem(pub String);

impl std::fmt::Display for Problem {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl From<rusqlite::Error> for Problem {
    fn from(e: rusqlite::Error) -> Self {
        Problem(format!("Couldn't read the LearningList database: {e}"))
    }
}

type Result<T> = std::result::Result<T, Problem>;

/// The database file; opened read-only when needed.
#[derive(Clone, Debug)]
pub struct Store {
    path: PathBuf,
}

impl Store {
    pub fn new(path: impl Into<PathBuf>) -> Self {
        Self { path: path.into() }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Opens the database read-only and checks it was made by a matching app version.
    pub fn open(&self) -> Result<Connection> {
        if !self.path.exists() {
            return Err(Problem(format!(
                "There is no LearningList database yet ({}). Open the LearningList app once.",
                self.path.display()
            )));
        }
        let conn = Connection::open_with_flags(
            &self.path,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )?;
        conn.busy_timeout(std::time::Duration::from_secs(5))?;
        let version: Option<i64> = conn
            .query_row(
                "SELECT MAX(version) FROM _sqlx_migrations WHERE success = 1",
                [],
                |r| r.get(0),
            )
            .map_err(|_| {
                Problem("This file isn't a LearningList database (no migrations).".into())
            })?;
        let version = version.unwrap_or(0);
        if version < SCHEMA_VERSION {
            return Err(Problem(format!(
                "The database is from an older LearningList (version {version}, this server needs \
                 {SCHEMA_VERSION}). Open the LearningList app once to update it."
            )));
        }
        if version > SCHEMA_VERSION {
            return Err(Problem(format!(
                "The database is from a newer LearningList (version {version}, this server knows \
                 {SCHEMA_VERSION}). Update the MCP server: it comes with the app."
            )));
        }
        Ok(conn)
    }
}

/// Setting (`settings` table) the app's Settings page writes: "on" lets AI clients change data.
pub const WRITES_SETTING: &str = "mcpWrites";

/// Whether changes from AI clients are turned on in the app (off when anything is unclear).
pub fn writes_allowed(conn: &Connection) -> bool {
    conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        [WRITES_SETTING],
        |r| r.get::<_, String>(0),
    )
    .is_ok_and(|v| v == "on")
}

#[derive(Debug, Serialize, PartialEq)]
pub struct LessonSummary {
    pub lesson_id: String,
    pub title: String,
    pub description: String,
    pub videos: i64,
    pub videos_done: i64,
    pub last_opened_at: Option<String>,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct VideoSummary {
    pub video_id: String,
    pub position: i64,
    pub title: String,
    pub channel: String,
    pub youtube_url: String,
    pub done: bool,
    /// Seconds where it was left (0: not started, or watched to the end)
    pub left_at_seconds: f64,
    /// Characters in its note
    pub note_length: usize,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Lesson {
    #[serde(flatten)]
    pub summary: LessonSummary,
    pub videos_list: Vec<VideoSummary>,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Note {
    pub video_id: String,
    pub lesson_id: String,
    pub lesson_title: String,
    pub video_title: String,
    pub youtube_url: String,
    pub done: bool,
    pub updated_at: String,
    /// The note, Markdown; times like [02:10] point into the video
    pub markdown: String,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct SearchHit {
    pub video_id: String,
    pub lesson_id: String,
    pub lesson_title: String,
    pub video_title: String,
    /// Part of the note around the first word found (empty if only the title matched)
    pub snippet: String,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct DayActivity {
    pub video_id: String,
    pub lesson_id: String,
    pub lesson_title: String,
    pub video_title: String,
    pub watched_seconds: i64,
    pub note_edits: i64,
    pub questions: i64,
    pub finished: bool,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct StudyDay {
    /// Local date, YYYY-MM-DD
    pub day: String,
    pub watched_seconds: i64,
    pub videos: Vec<DayActivity>,
}

fn youtube_url(id: &str) -> String {
    format!("https://www.youtube.com/watch?v={id}")
}

const LESSON_SELECT: &str = "
  SELECT l.id, l.title, l.description, l.last_opened_at,
    (SELECT COUNT(*) FROM lesson_items i WHERE i.lesson_id = l.id),
    (SELECT COALESCE(SUM(i.done), 0) FROM lesson_items i WHERE i.lesson_id = l.id)
  FROM lessons l";

fn lesson_summary(r: &rusqlite::Row) -> rusqlite::Result<LessonSummary> {
    Ok(LessonSummary {
        lesson_id: r.get(0)?,
        title: r.get(1)?,
        description: r.get(2)?,
        last_opened_at: r.get(3)?,
        videos: r.get(4)?,
        videos_done: r.get(5)?,
    })
}

/// All lessons, most recently opened first (like the Lessons page).
pub fn list_lessons(conn: &Connection) -> Result<Vec<LessonSummary>> {
    let mut stmt = conn.prepare(&format!(
        "{LESSON_SELECT} ORDER BY COALESCE(l.last_opened_at, l.created_at) DESC, l.title"
    ))?;
    let rows = stmt.query_map([], lesson_summary)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// A lesson with its videos in order.
pub fn get_lesson(conn: &Connection, lesson_id: &str) -> Result<Lesson> {
    let summary = conn
        .query_row(
            &format!("{LESSON_SELECT} WHERE l.id = ?1"),
            [lesson_id],
            lesson_summary,
        )
        .map_err(|e| match e {
            rusqlite::Error::QueryReturnedNoRows => Problem(format!(
                "No lesson with id {lesson_id}. list_lessons gives the ids."
            )),
            e => e.into(),
        })?;
    let mut stmt = conn.prepare(
        "SELECT id, position, video_title, channel, youtube_video_id, done, last_position,
                note_markdown
         FROM lesson_items WHERE lesson_id = ?1 ORDER BY position",
    )?;
    let videos = stmt.query_map([lesson_id], |r| {
        let note: String = r.get(7)?;
        let youtube: String = r.get(4)?;
        Ok(VideoSummary {
            video_id: r.get(0)?,
            position: r.get(1)?,
            title: r.get(2)?,
            channel: r.get(3)?,
            youtube_url: youtube_url(&youtube),
            done: r.get::<_, i64>(5)? == 1,
            left_at_seconds: r.get::<_, Option<f64>>(6)?.unwrap_or(0.0),
            note_length: note.chars().count(),
        })
    })?;
    Ok(Lesson {
        summary,
        videos_list: videos.collect::<rusqlite::Result<_>>()?,
    })
}

/// A video's note.
pub fn get_note(conn: &Connection, video_id: &str) -> Result<Note> {
    conn.query_row(
        "SELECT i.id, i.lesson_id, l.title, i.video_title, i.youtube_video_id, i.done,
                i.updated_at, i.note_markdown
         FROM lesson_items i JOIN lessons l ON l.id = i.lesson_id WHERE i.id = ?1",
        [video_id],
        |r| {
            let youtube: String = r.get(4)?;
            Ok(Note {
                video_id: r.get(0)?,
                lesson_id: r.get(1)?,
                lesson_title: r.get(2)?,
                video_title: r.get(3)?,
                youtube_url: youtube_url(&youtube),
                done: r.get::<_, i64>(5)? == 1,
                updated_at: r.get(6)?,
                markdown: r.get(7)?,
            })
        },
    )
    .map_err(|e| match e {
        rusqlite::Error::QueryReturnedNoRows => Problem(format!(
            "No video with id {video_id}. get_lesson or search_notes give the ids."
        )),
        e => e.into(),
    })
}

/// The words of a search, lower case, each once (as `searchWords` in `src/data/search.ts`).
pub fn search_words(query: &str) -> Vec<String> {
    let mut words: Vec<String> = Vec::new();
    for w in query.trim().to_lowercase().split_whitespace() {
        let w = w.trim_matches('"');
        if !w.is_empty() && !words.iter().any(|x| x == w) {
            words.push(w.to_string());
        }
    }
    words
}

fn fts_string(word: &str) -> String {
    format!("\"{}\"", word.replace('"', "\"\""))
}

fn like_pattern(word: &str) -> String {
    let mut p = String::from("%");
    for c in word.chars() {
        if matches!(c, '\\' | '%' | '_') {
            p.push('\\');
        }
        p.push(c);
    }
    p.push('%');
    p
}

/// Videos whose title or note has every word, best first; the same query as the Search page.
pub fn search_notes(conn: &Connection, query: &str) -> Result<Vec<SearchHit>> {
    let words = search_words(query);
    if words.is_empty() {
        return Ok(Vec::new());
    }
    let (indexed, short): (Vec<&String>, Vec<&String>) =
        words.iter().partition(|w| w.chars().count() >= MIN_INDEXED);

    let mut params: Vec<String> = Vec::new();
    let mut wheres: Vec<String> = Vec::new();
    let mut from = "lesson_items i";
    let mut order = "l.title, i.position";
    if !indexed.is_empty() {
        params.push(
            indexed
                .iter()
                .map(|w| fts_string(w))
                .collect::<Vec<_>>()
                .join(" "),
        );
        from = "search_index s JOIN lesson_items i ON i.id = s.item_id";
        wheres.push(format!("search_index MATCH ?{}", params.len()));
        // Weights per column: item_id, video_title, note_markdown
        order = "bm25(search_index, 0, 3, 1), l.title, i.position";
    }
    for word in short {
        params.push(like_pattern(word));
        let p = params.len();
        wheres.push(format!(
            "(i.video_title LIKE ?{p} ESCAPE '\\' OR i.note_markdown LIKE ?{p} ESCAPE '\\')"
        ));
    }
    let sql = format!(
        "SELECT i.id, i.lesson_id, l.title, i.video_title, i.note_markdown
         FROM {from} JOIN lessons l ON l.id = i.lesson_id
         WHERE {}
         ORDER BY {order}
         LIMIT {SEARCH_LIMIT}",
        wheres.join(" AND ")
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(rusqlite::params_from_iter(params.iter()), |r| {
        let note: String = r.get(4)?;
        Ok(SearchHit {
            video_id: r.get(0)?,
            lesson_id: r.get(1)?,
            lesson_title: r.get(2)?,
            video_title: r.get(3)?,
            snippet: snippet(&note, &words),
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// About 160 characters of `text` around the first of `words` found (case ignored).
pub fn snippet(text: &str, words: &[String]) -> String {
    const AROUND: usize = 80;
    let chars: Vec<char> = text.chars().collect();
    // One lower-case char per char, so positions match
    let lower: Vec<char> = chars
        .iter()
        .map(|c| c.to_lowercase().next().unwrap_or(*c))
        .collect();
    let first = words
        .iter()
        .filter_map(|w| {
            let w: Vec<char> = w.chars().collect();
            if w.is_empty() || w.len() > lower.len() {
                return None;
            }
            (0..=lower.len() - w.len()).find(|&i| lower[i..i + w.len()] == w[..])
        })
        .min();
    let Some(at) = first else {
        return String::new();
    };
    let start = at.saturating_sub(AROUND);
    let end = (at + AROUND).min(chars.len());
    let mut s: String = chars[start..end].iter().collect();
    s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if start > 0 {
        s.insert(0, '…');
    }
    if end < chars.len() {
        s.push('…');
    }
    s
}

fn is_day(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 10
        && b[4] == b'-'
        && b[7] == b'-'
        && b.iter()
            .enumerate()
            .all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
}

/// What was studied from `from` to `to` (both included), by day.
pub fn study_log(conn: &Connection, from: &str, to: &str) -> Result<Vec<StudyDay>> {
    if !is_day(from) || !is_day(to) {
        return Err(Problem(
            "Days are written YYYY-MM-DD, e.g. 2026-12-30.".into(),
        ));
    }
    let days: i64 = conn.query_row(
        "SELECT julianday(?2) - julianday(?1)",
        params![from, to],
        |r| r.get::<_, f64>(0),
    )? as i64;
    if days < 0 {
        return Err(Problem("`from` must not be after `to`.".into()));
    }
    if days >= MAX_LOG_DAYS {
        return Err(Problem(format!(
            "At most {MAX_LOG_DAYS} days at a time; ask for a shorter range."
        )));
    }
    let mut stmt = conn.prepare(
        "SELECT s.day, s.lesson_item_id, i.lesson_id, l.title, i.video_title, s.watched_seconds,
                s.note_edits, s.questions, s.finished
         FROM study_log s
         JOIN lesson_items i ON i.id = s.lesson_item_id
         JOIN lessons l ON l.id = i.lesson_id
         WHERE s.day BETWEEN ?1 AND ?2
           AND (s.watched_seconds > 0 OR s.note_edits > 0 OR s.questions > 0 OR s.finished = 1)
         ORDER BY s.day, l.title, i.position",
    )?;
    let rows = stmt.query_map(params![from, to], |r| {
        Ok((
            r.get::<_, String>(0)?,
            DayActivity {
                video_id: r.get(1)?,
                lesson_id: r.get(2)?,
                lesson_title: r.get(3)?,
                video_title: r.get(4)?,
                watched_seconds: r.get(5)?,
                note_edits: r.get(6)?,
                questions: r.get(7)?,
                finished: r.get::<_, i64>(8)? == 1,
            },
        ))
    })?;
    let mut out: Vec<StudyDay> = Vec::new();
    for row in rows {
        let (day, activity) = row?;
        match out.last_mut() {
            Some(last) if last.day == day => {
                last.watched_seconds += activity.watched_seconds;
                last.videos.push(activity);
            }
            _ => out.push(StudyDay {
                day,
                watched_seconds: activity.watched_seconds,
                videos: vec![activity],
            }),
        }
    }
    Ok(out)
}
