//! LearningList's MCP server: lets AI clients on this PC read the app's lessons, notes and
//! study log. It talks over stdio (the client starts it) and only ever reads the database.

pub mod bridge;
pub mod db;
pub mod server;
