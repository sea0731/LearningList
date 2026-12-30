//! The MCP tools: read lessons, notes and the study log; and, when turned on in the app's
//! Settings, add to them through the running app (`bridge.rs`).

use std::{future::Future, pin::Pin, sync::Arc};

use rmcp::{
    ErrorData as McpError, ServerHandler,
    handler::server::{router::tool::ToolRouter, wrapper::Parameters},
    model::{CallToolResult, ContentBlock},
    schemars, tool, tool_handler, tool_router,
};
use serde::{Deserialize, Serialize};

use crate::bridge;
use crate::db::{self, Problem, Store};

/// The tools that change data; offered only when the app's Settings allow it.
pub const WRITE_TOOLS: [&str; 3] = ["add_video", "append_to_note", "mark_done"];
/// Longest text added to a note at once.
pub const MAX_APPEND_CHARS: usize = 20_000;

type SendFuture = Pin<Box<dyn Future<Output = Result<String, Problem>> + Send>>;
/// Hands a change to the app (the named pipe; something else in tests).
pub type Sender = Arc<dyn Fn(&'static str, serde_json::Value) -> SendFuture + Send + Sync>;

#[derive(Clone)]
pub struct LearningList {
    store: Store,
    sender: Sender,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct AppendArgs {
    /// The video's id, from get_lesson or search_notes
    pub video_id: String,
    /// Markdown added at the end of the note, after an empty line. Times like [02:10] become
    /// links into the video.
    pub text: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct AddVideoArgs {
    /// The lesson's id, from list_lessons
    pub lesson_id: String,
    /// A YouTube video link, e.g. https://www.youtube.com/watch?v=… or https://youtu.be/…
    pub youtube_url: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct MarkDoneArgs {
    /// The video's id, from get_lesson or search_notes
    pub video_id: String,
    /// true (the default): watched; false: not done after all
    pub done: Option<bool>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct LessonArgs {
    /// The lesson's id, from list_lessons
    pub lesson_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NoteArgs {
    /// The video's id, from get_lesson or search_notes
    pub video_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SearchArgs {
    /// Words to find; every word must be in the note or the video title (any case, any part of
    /// a word)
    pub query: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct LogArgs {
    /// First day, YYYY-MM-DD (local date)
    pub from: String,
    /// Last day, YYYY-MM-DD (included); at most 366 days after `from`
    pub to: String,
}

/// A result as JSON, or a problem as an error the model can read.
fn answer<T: Serialize>(result: Result<T, Problem>) -> Result<CallToolResult, McpError> {
    match result {
        Ok(value) => Ok(CallToolResult::success(vec![ContentBlock::json(value)?])),
        Err(problem) => Ok(CallToolResult::error(vec![ContentBlock::text(problem.0)])),
    }
}

#[tool_router]
impl LearningList {
    /// Changes go to the running app over its named pipe.
    pub fn new(store: Store) -> Self {
        let sender: Sender =
            Arc::new(|tool, args| Box::pin(async move { bridge::send(tool, &args).await }));
        Self::with_sender(store, sender)
    }

    pub fn with_sender(store: Store, sender: Sender) -> Self {
        Self { store, sender }
    }

    /// The tools, without the ones that change data unless the app's Settings allow them. Made
    /// for every request, so turning it on or off counts from the client's next request.
    fn router(&self) -> ToolRouter<Self> {
        let router = Self::tool_router();
        let allowed = self
            .store
            .open()
            .is_ok_and(|conn| db::writes_allowed(&conn));
        if allowed {
            router
        } else {
            WRITE_TOOLS
                .iter()
                .fold(router, |router, name| router.with_disabled(*name))
        }
    }

    /// Hands a change to the app and turns its answer into the tool's result.
    async fn change(
        &self,
        tool: &'static str,
        args: serde_json::Value,
    ) -> Result<CallToolResult, McpError> {
        let result = (self.sender)(tool, args).await;
        Ok(match result {
            Ok(message) => CallToolResult::success(vec![ContentBlock::text(message)]),
            Err(problem) => CallToolResult::error(vec![ContentBlock::text(problem.0)]),
        })
    }

    #[tool(
        description = "All lessons with how many videos are done, most recently opened first.",
        annotations(title = "List lessons", read_only_hint = true, open_world_hint = false)
    )]
    async fn list_lessons(&self) -> Result<CallToolResult, McpError> {
        answer(self.store.open().and_then(|c| db::list_lessons(&c)))
    }

    #[tool(
        description = "A lesson and its videos in order: title, YouTube link, done or not, where \
                       it was left, and the length of each note.",
        annotations(title = "Get a lesson", read_only_hint = true, open_world_hint = false)
    )]
    async fn get_lesson(
        &self,
        Parameters(args): Parameters<LessonArgs>,
    ) -> Result<CallToolResult, McpError> {
        answer(
            self.store
                .open()
                .and_then(|c| db::get_lesson(&c, &args.lesson_id)),
        )
    }

    #[tool(
        description = "The Markdown note of one video, with its lesson and YouTube link.",
        annotations(title = "Get a note", read_only_hint = true, open_world_hint = false)
    )]
    async fn get_note(
        &self,
        Parameters(args): Parameters<NoteArgs>,
    ) -> Result<CallToolResult, McpError> {
        answer(
            self.store
                .open()
                .and_then(|c| db::get_note(&c, &args.video_id)),
        )
    }

    #[tool(
        description = "Finds videos whose note or title has all the words, best first (at most \
                       50), with a snippet of the note. Same results as the app's Search page.",
        annotations(title = "Search notes", read_only_hint = true, open_world_hint = false)
    )]
    async fn search_notes(
        &self,
        Parameters(args): Parameters<SearchArgs>,
    ) -> Result<CallToolResult, McpError> {
        answer(
            self.store
                .open()
                .and_then(|c| db::search_notes(&c, &args.query)),
        )
    }

    #[tool(
        description = "What was studied each day from one day to another: per video, seconds \
                       watched, note edits, questions asked to the app's AI, and whether it was \
                       finished that day. Days without study are left out.",
        annotations(
            title = "Get the study log",
            read_only_hint = true,
            open_world_hint = false
        )
    )]
    async fn get_study_log(
        &self,
        Parameters(args): Parameters<LogArgs>,
    ) -> Result<CallToolResult, McpError> {
        answer(
            self.store
                .open()
                .and_then(|c| db::study_log(&c, &args.from, &args.to)),
        )
    }

    #[tool(
        description = "Adds Markdown at the end of a video's note (after an empty line). Never \
                       replaces or deletes text; if the note is open in the app, the text appears \
                       there. Needs the LearningList app to be running.",
        annotations(
            title = "Add to a note",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn append_to_note(
        &self,
        Parameters(args): Parameters<AppendArgs>,
    ) -> Result<CallToolResult, McpError> {
        let text = args.text.trim();
        if text.is_empty() {
            return Ok(CallToolResult::error(vec![ContentBlock::text(
                "There is no text to add.",
            )]));
        }
        if text.chars().count() > MAX_APPEND_CHARS {
            return Ok(CallToolResult::error(vec![ContentBlock::text(format!(
                "That's too long: at most {MAX_APPEND_CHARS} characters at a time."
            ))]));
        }
        self.change(
            "append_to_note",
            serde_json::json!({ "video_id": args.video_id, "text": text }),
        )
        .await
    }

    #[tool(
        description = "Adds a YouTube video at the end of a lesson, with a new note (the title is \
                       fetched from YouTube). Needs the LearningList app to be running.",
        annotations(
            title = "Add a video",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = true
        )
    )]
    async fn add_video(
        &self,
        Parameters(args): Parameters<AddVideoArgs>,
    ) -> Result<CallToolResult, McpError> {
        self.change(
            "add_video",
            serde_json::json!({ "lesson_id": args.lesson_id, "youtube_url": args.youtube_url.trim() }),
        )
        .await
    }

    #[tool(
        description = "Marks a video as watched (done), or not done with done=false. Counts in \
                       the study log like doing it in the app. Needs the LearningList app to be \
                       running.",
        annotations(
            title = "Mark done",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn mark_done(
        &self,
        Parameters(args): Parameters<MarkDoneArgs>,
    ) -> Result<CallToolResult, McpError> {
        self.change(
            "mark_done",
            serde_json::json!({ "video_id": args.video_id, "done": args.done.unwrap_or(true) }),
        )
        .await
    }
}

#[tool_handler(
    router = self.router(),
    name = "learninglist",
    instructions = "Access to the user's LearningList app: lessons (lists of YouTube videos), one Markdown note per video, and a daily study log. Start with list_lessons or search_notes; ids from those go into get_lesson and get_note. Note times like [02:10] point into the video. Reading always works; add_video, append_to_note and mark_done are only offered when the user allowed changes in the app's Settings, and need the app to be running."
)]
impl ServerHandler for LearningList {}
