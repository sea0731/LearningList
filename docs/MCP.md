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

These only read, and always work:

| Tool | Gives |
|---|---|
| `list_lessons` | All lessons with how many videos are done, most recently opened first |
| `get_lesson(lesson_id)` | A lesson's videos in order: title, YouTube link, done, where it was left, note length |
| `get_note(video_id)` | One video's Markdown note, with its lesson and link |
| `search_notes(query)` | Videos whose note or title has all the words: the same results as the Search page, with a snippet |
| `get_study_log(from, to)` | Per day (YYYY-MM-DD, at most 366 days): per video, seconds watched, note edits, AI questions, finished |

These change data. They are offered only when **Settings → AI clients (MCP) → Allow AI clients to
make changes** is on (off by default), and they need the app to be running:

| Tool | Does |
|---|---|
| `append_to_note(video_id, text)` | Adds Markdown at the end of a note, after an empty line (at most 20,000 characters) |
| `add_video(lesson_id, youtube_url)` | Adds a video at the end of a lesson, with a new note (the title comes from YouTube) |
| `mark_done(video_id, done?)` | Marks a video done, or not done with `done: false` |

Nothing deletes or replaces text.

## How changes are made

The server still never writes the database. It hands each change to the **running app**, which
makes it with the same code as when you do it yourself. That keeps the rules in `src/data/` in one
place, so:

- The app lists the change in the study log.
- A HackMD note is marked as not synced yet.
- A note open in the editor gets the text through the editor. It shows up right away, and your
  next typing can't overwrite it.
- Open pages show the change, and a small notice in the app says what the AI client did.

The cost is that changes need the app to be open. Without it the tools answer "LearningList isn't
running"; reading still works.

The way there:

1. The server connects to the app's named pipe, `\\.\pipe\learninglist-mcp-<Windows user name>`.
   Windows' default security lets only that user write to it.
2. It sends one JSON line (`{"tool": …, "args": …}`).
3. The Rust side (`src-tauri/src/mcp_bridge.rs`) passes it to the UI as the event `mcp-request`.
4. The UI (`src/features/mcp/`) checks the setting again, makes the change, and answers with the
   command `mcp_reply`.
5. The server gets one JSON line back (`{"ok": …, "message": …}`) and gives the message to the AI.

The list of tools is worked out for every request from the setting in the database, so turning
it on or off counts from the client's next request. Some clients only ask for the list when they
start: restart the client then.

## Add it to an AI client

The installer puts `learninglist-mcp.exe` next to the app
(`%LOCALAPPDATA%\LearningList\learninglist-mcp.exe`). **Settings → AI clients (MCP)** shows the
setup with the real path and a **Copy** button:

- **Claude Code:** run `claude mcp add learninglist --scope user -- "<path>"` once.
- **Claude Desktop:** add `{"mcpServers": {"learninglist": {"command": "<path>"}}}` to
  `%APPDATA%\Claude\claude_desktop_config.json`, then restart Claude Desktop.

The path stays the same across updates.

**Updating while a client uses it:** Windows can't overwrite a running `.exe`. The installer's
hook (`src-tauri/windows/installer-hooks.nsh`) renames the running one to
`learninglist-mcp.old.exe` first. The old copy keeps serving until the client restarts it, and is
deleted at the next update or Windows restart.

## Development

- `cargo test` in `mcp-server/`: the tests build a database with the app's own migrations
  (`src-tauri/migrations/`) and call the tools, also over a real MCP connection.
- **When the app gets a new migration**, the test `knows_every_migration_of_the_app` fails until
  `SCHEMA_VERSION` in `src/db.rs` is raised and the queries are checked against the change.
- The search query copies `src/data/search.ts`. Change both together.
- CI runs `cargo fmt --check`, `clippy` and `cargo test` for it in the Rust job.
- **Bundling:** `npm run build:mcp` (`scripts/build-mcp.mjs`) builds it in release mode and copies
  it to `src-tauri/binaries/learninglist-mcp-<target triple>.exe`, where `bundle.externalBin`
  picks it up. `tauri build` runs it first; `tauri dev` only when the file is missing.
  `cargo` in `src-tauri/` needs that file too (Tauri checks it), so run `npm run build:mcp` once
  after cloning.
- Its version follows the app's (`npm run version:set` writes both).
