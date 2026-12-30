# MCP server

`learninglist-mcp` lets AI clients on this PC (Claude Code, Claude Desktop, …) read your
lessons, notes and study log through **MCP** (Model Context Protocol). You can then ask, for
example, "quiz me on what I studied this week" or "which of my notes mention lifetimes?".

## How it works

- A small separate program in [`mcp-server/`](../mcp-server), written in Rust with the official
  SDK (`rmcp`).
- The AI client starts it and talks to it over **stdio**. There is no network port, and nothing
  runs when no client is using it.
- It opens the app's database **read-only**:
  `%APPDATA%\com.sea0731.learninglist\learninglist.db`. To read another file (a copy, or a
  backup), set `LEARNINGLIST_DB` to its path.
- The file is opened again for every request, so it's never kept locked. Reading works while
  the app is open and while it's closed.
- It checks the database version. If the database is older (the app hasn't updated it yet) or
  newer (the server is older than the app), the tools answer with what to do instead of
  guessing.

**Privacy:** whatever a tool returns goes to the AI service behind your client (e.g. Anthropic for
Claude). The server never reads the Credential Manager, so your API keys and tokens stay out of
reach.

## Tools

All tools only read.

| Tool | Gives |
|---|---|
| `list_lessons` | All lessons with how many videos are done, most recently opened first |
| `get_lesson(lesson_id)` | A lesson's videos in order: title, YouTube link, done, where it was left, note length |
| `get_note(video_id)` | One video's Markdown note, with its lesson and link |
| `search_notes(query)` | Videos whose note or title has all the words: the same results as the Search page, with a snippet |
| `get_study_log(from, to)` | Per day (YYYY-MM-DD, at most 366 days): per video, seconds watched, note edits, AI questions, finished |

## Use it now (before the installer includes it)

Build it once:

```sh
cd mcp-server
cargo build --release
```

Then add it to Claude Code (use the full path):

```sh
claude mcp add learninglist -- C:\path\to\LearningList\mcp-server\target\release\learninglist-mcp.exe
```

For Claude Desktop, add this to its `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "learninglist": {
      "command": "C:\\path\\to\\LearningList\\mcp-server\\target\\release\\learninglist-mcp.exe"
    }
  }
}
```

Step 28 puts the server in the installer and adds a Settings page with this setup ready to
copy.

## Development

- `cargo test` in `mcp-server/`: the tests build a database with the app's own migrations
  (`src-tauri/migrations/`) and call the tools, also over a real MCP connection.
- **When the app gets a new migration**, the test `knows_every_migration_of_the_app` fails until
  `SCHEMA_VERSION` in `src/db.rs` is raised and the queries are checked against the change.
- The search query copies `src/data/search.ts`. Change both together.
- CI runs `cargo fmt --check`, `clippy` and `cargo test` for it in the Rust job.
