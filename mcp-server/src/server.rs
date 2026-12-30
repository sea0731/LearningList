//! The MCP tools: read lessons, notes and the study log.

use rmcp::{
    ErrorData as McpError, ServerHandler,
    handler::server::wrapper::Parameters,
    model::{CallToolResult, ContentBlock},
    schemars, tool, tool_handler, tool_router,
};
use serde::{Deserialize, Serialize};

use crate::db::{self, Problem, Store};

#[derive(Clone)]
pub struct LearningList {
    store: Store,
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
    pub fn new(store: Store) -> Self {
        Self { store }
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
}

#[tool_handler(
    name = "learninglist",
    instructions = "Read-only access to the user's LearningList app: lessons (lists of YouTube videos), one Markdown note per video, and a daily study log. Start with list_lessons or search_notes; ids from those go into get_lesson and get_note. Note times like [02:10] point into the video."
)]
impl ServerHandler for LearningList {}
