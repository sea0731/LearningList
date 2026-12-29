# Architecture

LearningList is a **Tauri 2** desktop app: a React UI running in the Windows WebView2 window,
and a Rust backend in the same process. There is no server; data lives in a local SQLite file.

```
┌─────────────────────────── LearningList.exe ───────────────────────────┐
│                                                                        │
│  UI (WebView2)  — React + TypeScript + Vite                            │
│    src/app        router, app frame                                    │
│    src/features   one folder per feature (lessons, watch, chat, …)     │
│    src/components shared components; ui/ = shadcn/ui (generated)       │
│    src/data       database access: one repository per table            │
│    src/lib        small helpers, typed wrappers around Tauri commands  │
│        │                                                               │
│        │ invoke("command", args)  /  Channel for streamed data         │
│        ▼                                                               │
│  Rust backend — src-tauri/src                                          │
│    commands/      the only functions the UI can call                   │
│    db.rs          database file name + migrations (migrations/*.sql)   │
│    backup.rs      backup files, restore on start                       │
│    youtube.rs     YouTube oEmbed (title, channel)                      │
│    secrets.rs     Windows Credential Manager (keyring)                 │
│    ai/            AI assistant: Gemini client, key + model commands    │
│    hackmd.rs      HackMD client: token, notes                          │
│    google.rs      Google sign-in + YouTube Data API (playlists)        │
│    plugins        SQLite (tauri-plugin-sql), opener, …                 │
│                                                                        │
└────────────────────────────────────────────────────────────────────────┘
          │                                     │
   %APPDATA%\com.sea0731.learninglist\     Gemini API, api.hackmd.io,
   learninglist.db                          YouTube (oEmbed, Data API)
```

## Rules

- **Secrets never reach the UI.** Keys and tokens are read only in Rust; the UI only learns
  whether a key is set.
- **Internet calls that need a secret run in Rust.** The UI asks through a command.
- **Capabilities** (`src-tauri/capabilities/`) allow the UI only what it needs.
- **Plugins before own Rust code**, to keep the Rust part small.
- UI code imports with `@/…` (= `src/…`).

## Folders

| Path | What |
|---|---|
| `src/app/routes.tsx` | All pages; shared by the real router and by tests |
| `src/features/<name>/` | Pages, components, hooks and tests of one feature |
| `src/data/` | Database: `Db` interface + repositories (see [DATA_MODEL.md](DATA_MODEL.md)) |
| `src/app/DataProvider.tsx` | `useData()` gives pages the repositories |
| `src/lib/` | Helpers and typed wrappers around Tauri commands (e.g. `appInfo.ts`) |
| `src/components/ui/` | shadcn/ui components, added with `npx shadcn@latest add <name>` |
| `src/test/setup.ts` | Vitest setup (jest-dom matchers, cleanup) |
| `src-tauri/src/lib.rs` | Builds the Tauri app: plugins and command list |
| `src-tauri/src/db.rs`, `src-tauri/migrations/` | Database migrations (run by the SQL plugin) |
| `src-tauri/src/commands/` | Tauri commands, each with unit tests |
| `src-tauri/src/secrets.rs` | Secrets in Windows Credential Manager; the UI only sees "set?" and the last 4 characters |
| `src-tauri/src/ai/` | AI assistant (Gemini): key check, model list, `ai_ask` streams an answer through a `Channel` (one retry when busy, `ai_cancel` stops it), errors mapped to `AiError` |
| `src-tauri/src/hackmd.rs` | HackMD API v1 client (`me`, notes list/get/create/update); token from Credential Manager, sent as `Authorization: Bearer`; errors mapped to `HackmdError` |
| `src-tauri/src/export.rs` | Writes an exported lesson to the `.md` file chosen in the save dialog (refuses any other kind of file) |
| `src-tauri/src/google.rs` | Google sign-in (OAuth for installed apps: browser + loopback `127.0.0.1` + PKCE, `youtube.readonly`), token refresh with one retry on 401, YouTube Data API calls (my playlists, a playlist's videos without deleted/private ones, paged); client and refresh token in Credential Manager, access token only in memory |
| `src-tauri/tauri.conf.json` | App name, window, bundle (installer) settings |

## Commands

| Command | What it does |
|---|---|
| `npm run tauri dev` | Run the app with hot reload |
| `npm run tauri build` | Build the Windows installer (`src-tauri/target/release/bundle/`) |
| `npm test` | Frontend tests (Vitest, jsdom) |
| `npm run lint` / `typecheck` / `format:check` | ESLint / TypeScript / Prettier |
| `npm run check:rust` | `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test` |

## Testing

- Repositories are tested against a real in-memory SQLite with the real migrations
  (`src/test/memoryDb.ts`); `renderApp(path)` renders the whole app with one.
- UI: Vitest + Testing Library. Tauri calls are mocked at the `src/lib` wrapper
  (e.g. `vi.mock("@/lib/appInfo")`), so tests run without the Rust side.
- Rust: unit tests in `src-tauri/src/tests/`, one file per module (`backup.rs` → `backup_tests.rs`);
  HTTP clients are tested against a fake server (`wiremock`). Tests that need the real internet are `#[ignore]`d:
  `cargo test -- --ignored`.
- HTTP from Rust: `reqwest` with Windows' own TLS (`native-tls`), so no C crypto library has
  to be compiled.

## Saving notes

- `useAutosave` (`src/features/watch/`) saves a second after typing stops, when the editor goes
  away (other video, other page) and before the window closes.
- Closing the window: `installCloseGuard()` (`src/lib/closeGuard.ts`) listens for the close
  request, runs everything registered with `onBeforeClose()` (at most 3 s), then closes the
  window. That needs the `core:window:allow-destroy` permission.
- Saves of one note go through `queueSave`, one after another; `savesDone(id)` waits for them
  before the note is read again.

## YouTube player

- Own small wrapper around the official IFrame Player API: `src/lib/youtube/iframeApi.ts`
  (`loadYouTubeApi`, `createPlayer`, error code meanings). No `react-youtube`: we need the
  player object directly (time, seek), and the wrapper is ~100 lines.
- The UI is served from `http://localhost:1420` in `tauri dev` and from `http://tauri.localhost`
  in the built app. **Both work with YouTube embeds as they are** (checked 2026-12-26, WebView2
  159): no `tauri-plugin-localhost` or `Referer` change needed.
- On the watch page, `src/features/watch/YouTubePlayer.tsx` creates the player **once**;
  Previous / Next load the other video into the same player (`cueVideoById`). Wide and narrow
  layouts use the same elements (only CSS order and size change), so resizing the window doesn't
  reload the video.
- If embeds ever break (player error **153**), the fixes to try are, in order: serve the UI from
  `http://localhost:<port>` with `tauri-plugin-localhost`, or set a `Referer` header.

### Self-test

`/debug/youtube` plays four test videos (short, 10 min, 4 h). Started with
`LEARNINGLIST_SELFTEST_OUT=<file>`, the app opens that page, plays each video muted, checks that
time advances and that seeking arrives, writes a JSON report to the file and exits:

```sh
LEARNINGLIST_SELFTEST_OUT=report.json npm run tauri dev           # dev (localhost:1420)
npm run tauri build -- --no-bundle
LEARNINGLIST_SELFTEST_OUT=report.json src-tauri/target/release/learninglist.exe   # built app
```

## AI assistant

- The key lives in Windows Credential Manager (`src-tauri/src/secrets.rs`); only Rust reads it,
  and it travels only in the `x-goog-api-key` header. The UI sees its last 4 characters.
- `ai_ask` streams the answer through a Tauri `Channel` (`AskEvent`: `text` pieces, `retrying`),
  and resolves with how it ended. `ai_cancel(requestId)` stops it.
- The chat (`src/features/chat/`) builds the **system prompt in TypeScript**
  (`systemPrompt.ts`): the lesson, the open video and the player's time, and the notes of
  **This video** or the **Whole lesson** (cut to about 100,000 characters). The AI can't watch
  the video; it only reads titles and notes.
- Answers are Markdown, shown with the note editor's preview code and the same plugins:
  `rehype-sanitize` first, then timestamps become links that jump the video.
- Chats are saved per video (`chat_threads`, `chat_messages`; `src/data/chats.ts`); the most
  recent one opens again with the video. Failed answers aren't saved; a stopped answer keeps
  what arrived.
- **Add to note** goes through the open editor (`NoteHandle.addQuestion`), so it's saved like
  typing and never overwritten by the editor's own autosave.
- **Ask about the video** sends the video's YouTube link as a `fileData` part (only for that
  question, at low media resolution). Rust only accepts `https://www.youtube.com/watch?v=<id>`.
  Gemini's free tier allows about 8 hours of YouTube video a day, so it's never the default.

## HackMD sync

- A video's note is **local** or **linked** to one HackMD note (`note_source`,
  `hackmd_note_id`). The app always keeps a copy in `note_markdown`, so the note works offline.
- `hackmd_base` is HackMD's text at the last sync; `hackmd_dirty` is 1 while the copy has changes
  not sent yet (set by `updateNote` when the text differs from the base).
- `syncNote` (`src/features/hackmd/sync.ts`) reads HackMD's text. **Content** is compared, not
  times: HackMD changed meanwhile if its text differs from the base.

  | HackMD changed | App has unsent changes | Result |
  | --- | --- | --- |
  | no | no | nothing to do |
  | no | yes | `PATCH` the app's text |
  | yes | no | take HackMD's text, reload the editor |
  | yes | yes | **conflict**: Keep mine / Take HackMD's |

- When it runs (`useHackmdSync`): when a linked video opens (the editor is read-only until
  then), 5 s after a save, when the video is left, and before the window closes. Each run is two
  API calls (`GET`, maybe `PATCH`). If HackMD can't be reached, the copy stays dirty and is sent
  on the next run (or **Try again**).
