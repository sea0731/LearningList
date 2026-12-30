# LearningList — Roadmap

Windows desktop app for learning from YouTube. A **lesson** is a list of videos; every video has
exactly one **note**, shown on the right half of the window while the video plays on the left.
Notes live in the app, or are synced with HackMD. An AI assistant (Google Gemini, free tier)
answers questions about the lesson.

Tauri 2 (Rust backend, React + TypeScript + Vite frontend, Tailwind). Local only: data in one
SQLite file on this PC, no server, no account needed to open the app. Installed with a normal
Windows installer; started from the Start menu like any other app.

**Legend:** 🤖 = Claude does it · 👤 = you do it · ✅ = how to verify before moving on

**Workflow per step:** create `feature/step-N-...` branch → do the step → verify ✅ →
CI green → merge PR to `main` → tick the box here.

**Rules for the whole project**
- Secrets (Gemini API key, HackMD token, Google refresh token) are stored in the **Windows
  Credential Manager** (Rust `keyring` crate), never in the database and never sent to the UI.
- Every call to the internet that needs a secret (Gemini, HackMD, YouTube Data API) runs in
  **Rust**. The UI asks Rust through Tauri commands and only gets results back.
- Tauri **capabilities** allow the UI only what it needs: the SQL plugin, our own commands, and
  opening links in the browser.
- One video ↔ one note: the note is stored on the video's row (`lesson_items`), so there is never
  a video without a note or a note with two videos.
- Rust stays small: plugins first, own Rust code only for secrets and internet calls.

---

## Phase 0 — Environment & Repo

### [x] Step 0 — Tools, Git, GitHub
- [x] 🤖 Check Node.js LTS, npm, Git, GitHub CLI; install what's missing
  (Node 26.15, npm 11.21, Git updated 2.40 → 2.56.1, gh 2.106 logged in)
- [x] 👤 Install **Rust** (`rustup`, MSVC toolchain) and **Microsoft C++ Build Tools**
  ("Desktop development with C++"); WebView2 is already in Windows 11
  (already installed; Rust updated 1.70 → 1.101.0)
- [x] 🤖 `rustc --version`, `cargo --version`, Tauri's prerequisites check (`tauri info`: all ✔)
- [x] 🤖 `git init`, `.gitignore` (incl. `target/`, `.env*`, `*.db`), `.gitattributes` (LF)
- [x] 👤/🤖 GitHub repo `sea0731/LearningList` (private at first, **public** since 2026-12-28 for free
  Actions minutes), first push; roadmap moves to `docs/`
- [x] 👤 Protect `main`: changes only through a PR, force pushes and deleting blocked, also for
  admins (on since the repo is public)
- ✅ `cargo --version` and `node -v` work; repo visible on GitHub

## Phase 1 — Project Skeleton

### [x] Step 1 — Create the Tauri project
- [x] 🤖 `create-tauri-app`: React + TypeScript + Vite; app name `LearningList`, identifier
  `com.sea0731.learninglist` (Tauri 2.13, React 19, Vite 8, TypeScript 6)
- [x] 🤖 Add Tailwind, shadcn/ui, React Router, Prettier, ESLint, Vitest + Testing Library
  (Tailwind 4, shadcn/ui Nova preset, React Router 8, Vitest 5)
- [x] 🤖 Folders: `src/` (UI: `app`, `components`, `features`, `lib`), `src-tauri/src/` (Rust:
  `commands`; `secrets`, `clients` added in Steps 12–13); see [ARCHITECTURE.md](ARCHITECTURE.md)
- [x] 🤖 `npm run lint`, `npm test`, `cargo test`, `cargo clippy`, `npm run tauri build` pass
  (2 UI tests, 2 Rust tests; installer: NSIS 1.5 MB, MSI 2.2 MB)
- [x] 👤 `npm run tauri dev` → the app window opens
- ✅ Window opens in dev; the built installer installs and starts the app

### [x] Step 2 — YouTube player test (do this first, it's the riskiest part)
**Rules**
- YouTube embeds can refuse to play inside desktop apps (**error 153**) when the page's address
  or `Referer` isn't one YouTube accepts. Tauri 2 on Windows serves the UI from
  `http://tauri.localhost`.
- [x] 🤖 Test page with the YouTube IFrame Player API (own wrapper instead of `react-youtube`): play,
  pause, seek, read the current time; **self-test mode** checks it without looking at the window
- [x] 🤖 Try in `tauri dev` **and** in the installed build (they use different addresses):
  all 4 test videos play and seek from `http://localhost:1420` and `http://tauri.localhost`
- [x] 🤖 Not needed (no error 153). If it ever fails: serve the UI from `http://localhost:<port>`
  with `tauri-plugin-localhost`, or set the `Referer`; note what worked in `docs/ARCHITECTURE.md`
- [x] 👤 Try 5 different videos, incl. a long one and one with "embedding allowed" only
- ✅ Videos play, seek and report their time in the **installed** app

### [x] Step 3 — CI with GitHub Actions
- [x] 🤖 `.github/workflows/ci.yml` on `windows-latest`: format → lint → typecheck → `npm test`
  → `cargo fmt --check`, `cargo clippy`, `cargo test` → `tauri build` (frontend checks on Ubuntu;
  installer not uploaded: the account's artifact storage quota is full)
- [x] 🤖 Cache Rust builds (`Swatinem/rust-cache`) so CI stays under ~10 min (first run 17 min
  without cache)
- [x] 👤 Make CI a required status check on `main` (both jobs: Frontend, Rust + Windows installer)
- ✅ Open a test PR → checks run and pass

## Phase 2 — Local data

### [x] Step 4 — SQLite database
**Rules**
- The database file is `learninglist.db` in the app's data folder
  (`%APPDATA%\com.sea0731.learninglist\`).
- Changes to the tables only through numbered migrations; never edit an old one.
- [x] 🤖 `tauri-plugin-sql` (SQLite) with migrations registered in Rust (`src-tauri/migrations/`,
  a test checks every file is registered)
- [x] 🤖 Tables (UUID `id`, `created_at`, `updated_at`):
  - `lessons`: title, description, last opened
  - `lesson_items`: lesson, position, YouTube video ID, video title, channel, note source
    (`local` / `hackmd`), note Markdown, HackMD note ID, HackMD last-seen time
  - `chat_threads`, `chat_messages` (Phase 5)
- [x] 🤖 Repository layer in TypeScript (one file per table) + tests against an in-memory database
  (`src/data/`; Node's built-in `node:sqlite` with the real migrations; 14 tests)
- [x] 🤖 Checked in the built app: database created in `%APPDATA%`, migration 1 recorded, all tables
  there
- [x] 🤖 [DATA_MODEL.md](DATA_MODEL.md)
- ✅ Tests pass; data survives closing and reopening the app

### [x] Step 5 — Backup
- [x] 🤖 **Settings → Backup**: **Back up now** copies the database to a folder you choose (e.g. in
  OneDrive or Google Drive); **Restore** from a backup file (asks first)
- [x] 🤖 Automatic backup on start, at most once a day, keeping the last 7 (only when there is at
  least one lesson; manual backups are never deleted)
- [x] 🤖 Backups with `VACUUM INTO` (consistent in WAL mode); restore = check file → restart → swap
  before the database opens, old one kept as `learninglist.db.before-restore`
- [x] 🤖 Checked in the built app: staged restore swapped in on start, automatic backup written
- ✅ Delete a lesson, restore yesterday's backup → the lesson is back

## Phase 3 — Lessons

### [x] Step 6 — App frame & lessons list
- [x] 🤖 Side bar: **Lessons**, **Search** (Phase 8, shown as "Soon"), **Settings**
- [x] 🤖 **Lessons** page: cards with title, number of videos, last opened (the app opens here)
- [x] 🤖 Create / rename / delete a lesson (delete asks first); tests for each (12 UI tests)
- ✅ Create a lesson, restart the app → it's still there

### [x] Step 7 — Videos in a lesson
**Rules**
- Accepted links: `youtube.com/watch?v=`, `youtu.be/`, `youtube.com/shorts/`, `youtube.com/embed/`,
  with or without `&t=` and `&list=`. Anything else shows an error.
- Title and channel come from YouTube **oEmbed** (no API key), fetched in Rust. If it fails (e.g.
  offline), the video ID is the title and it's fetched again later.
- A new video gets a new note from the template below.
- [x] 🤖 One function that reads the video ID from a link; unit tests for every form above
  (also `m.`, `music.`, `/live/`, `?si=`; 35 tests)
- [x] 🤖 Lesson page: **Add video** (paste a link), list with thumbnail, title, channel
- [x] 🤖 oEmbed in Rust (`src-tauri/src/youtube.rs`, tested against a fake server and once against
  the real YouTube); not found / not embeddable are refused, offline adds the video and the title
  is fetched when the lesson opens again; the same video can't be added twice
- [x] 🤖 Reorder by drag and drop (`@dnd-kit`, also **Move up / down** in the menu), remove (deletes
  its note too, after asking); **Open on YouTube**
- [x] 🤖 Note template:
  ```markdown
  # {video title}
  > Source: {youtube url}

  ## Summary
  ## Key points
  - [00:00]
  ## Questions
  ## Takeaways
  ```
- ✅ Paste each link form → the right video is added; reorder survives a restart

## Phase 4 — Watch + note (the main screen)

### [ ] Step 8 — Split view
- [x] 🤖 Watch page: **video on the left half, note on the right half** (side bar hidden; opened by
  clicking a video in the lesson)
- [x] 🤖 Divider that can be dragged (or moved with ← →); width remembered (setting `watchSplit`,
  20–80 %)
- [x] 🤖 Narrow window (< 900 px): video on top, note below; the player isn't reloaded when the
  layout switches
- [x] 🤖 **Previous / Next** video in the lesson (same player, new video); back returns to the
  lesson page
- [x] 🤖 Window size and position remembered (`tauri-plugin-window-state`)
- ✅ Open a video → video left, note right; drag the divider; Next opens the next video and its note

### [ ] Step 9 — Note editor
- [x] 🤖 Markdown editor with preview (`@uiw/react-md-editor`, with code highlighting; loaded when a
  video is first opened, so the app still starts fast)
- [x] 🤖 Autosave a second after typing stops; "Saved" / "Saving…" shown ("Couldn't save" + a
  message on errors; the next change tries again)
- [x] 🤖 Closing the window or leaving the page saves first (saves of one note run in order; a note
  is read only after its saves finished)
- ✅ Type, close the app right away, reopen → the text is still there

### [ ] Step 10 — Timestamps
**Rules**
- A timestamp is written as `[mm:ss]` or `[h:mm:ss]` in the Markdown, so it's still readable in
  HackMD.
- [x] 🤖 **Insert time** button (clock in the editor's toolbar) and `Ctrl+Shift+T`: writes the
  player's current time at the cursor
- [x] 🤖 In the preview, a timestamp is a link: click → the video jumps there and plays (not inside
  code); web links open in the browser; HTML in notes is sanitized (`rehype-sanitize`)
- [x] 🤖 Unit tests: reading and writing times, over one hour, invalid text left alone
- [ ] 👤 Use the app for a week of real learning before Phase 5
- ✅ Insert a time, click it later → the video jumps to that moment

### [ ] Step 11 — First release
- [x] 🤖 `.github/workflows/release.yml` (`tauri-action`): on tag `v*`, build the Windows
  installer (NSIS `.exe`) and attach it to a GitHub Release (checks the tag matches the version;
  `npm run version:set x.y.z` sets it in all five files)
- [x] 🤖 [DEPLOY.md](DEPLOY.md): how to release, where the data and backups are
- [ ] 👤 Release `v0.1.0`, install it, pin it to the taskbar
- ✅ Installed app starts from the Start menu and keeps its data after reinstalling

## Phase 5 — AI study assistant (Gemini, free tier)

**Rules**
- **Gemini only for now.** Its API has a free tier (key from Google AI Studio, no card). Claude may
  be added later as a paid second provider (see *Later*), so the Rust side has one `ai` module
  with the Gemini client behind it, and the UI never talks about a specific provider except in
  Settings.
- **Free tier limits**: few requests per minute and per day, set per Google Cloud project, not
  guaranteed and changed by Google without notice; the strongest (Pro) models aren't free. The
  app uses a *Flash* model by default and says clearly when the daily limit is used up (it resets
  at midnight Pacific time).
- **Privacy**: on the free tier Google may use what is sent (your notes and questions) to improve
  its products. Settings says so; don't put private data in notes you ask about.
- The key is pasted in Settings and stored in Credential Manager. Calls only from Rust:
  `POST https://generativelanguage.googleapis.com/v1beta/models/<model>:streamGenerateContent?alt=sse`
  with the key in the `x-goog-api-key` header (never in the URL, so it isn't logged), using
  `reqwest` + `eventsource-stream`. The text pieces are sent to the UI through a Tauri `Channel`.
- The assistant gets: lesson title, video title and channel, the current note, the current video
  time, and the chat so far (Gemini roles `user` / `model`, instructions in
  `systemInstruction`). "Whole lesson" adds the other notes of the lesson.
- Model names change often: the list in Settings comes from `GET /v1beta/models`, not from the
  code.

### [ ] Step 12 — Secrets & Gemini key in Settings
- [x] 🤖 Rust `secrets` module: save / read / delete with `keyring` (Windows Credential Manager);
  the UI can only ask "is a key set?" and "last 4 characters"
- [x] 🤖 **Settings → AI assistant**: paste the key → Rust checks it with `GET /v1beta/models` (costs
  no quota) → saved; **Remove key**; model choice (Flash models first); the free-tier privacy note
- [x] 👤 Create a Gemini API key at aistudio.google.com (Get API key; no billing needed)
- ✅ A wrong key shows an error; a right key saves and shows `…abcd`; it's in Credential Manager,
  not in the database

### [ ] Step 13 — Gemini client in Rust
- [x] 🤖 `ai_ask` command: streaming request, sends text pieces through a `Channel`
- [x] 🤖 Clear errors: wrong or revoked key, **per-minute limit** (wait and retry once),
  **daily limit used up** (no retry; says when it resets), overloaded (503, one retry), answer
  blocked by Gemini's safety filter, no internet
- [x] 🤖 **Stop**: cancels the running request
- [x] 🤖 Tests against a fake server (`wiremock`): streamed text, each error, cancel
- ✅ `cargo test` green; a debug button streams a short answer into the window

### [ ] Step 14 — Chat on the watch page
- [x] 🤖 Chat panel that opens over the note (or next to it in a wide window)
- [x] 🤖 Switch **This video / Whole lesson**; system prompt built in TypeScript, tested
- [x] 🤖 Answers shown as Markdown (sanitized, like the note); timestamps in answers can be
  clicked, as in the note
- [x] 🤖 No key yet → the panel links to Settings; daily limit used up → says so, chat stays
  readable
- ✅ Ask "what is this video about?" → the answer streams in and uses your note

### [ ] Step 15 — Save chats & quick actions
- [x] 🤖 Chats saved per video; **New chat**; list of earlier chats
- [x] 🤖 Quick actions: **Explain this part** (uses the current time), **Quiz me**, **Summarize my
  note**
- [x] 🤖 **Add to note** on an answer: appends it under `## Questions`
- [x] 🤖 Check whether Gemini can watch the YouTube video itself (it accepts public YouTube links
  as input): if the free tier allows it, an **Ask about the video** action; long videos use a lot of
  the daily quota, so it's never the default
- [x] 👤 Release `v0.2.0`
- ✅ Close and reopen the video → the chat is still there; **Add to note** puts the answer in the note

## Phase 6 — HackMD

**Rules**
- HackMD has no "Sign in with HackMD" for other apps. Linking = pasting a **personal API token**
  (HackMD → Settings → API), stored in Credential Manager. Calls from Rust only.
- HackMD pages are not shown in an iframe. The note's Markdown is loaded through the API
  (`api.hackmd.io/v1`) and edited in the app's own editor.
- Per video: the note is either **local** or **linked to one HackMD note**, never both.
- Before saving to HackMD, the app checks whether the note was changed there since it was
  loaded. If so, it asks instead of overwriting.
- Offline: edits are kept locally and sent when HackMD can be reached again.

### [ ] Step 16 — Link a HackMD account
- [x] 🤖 Rust HackMD client: `me`, list notes, get, create, update; tests against a fake server
- [x] 🤖 **Settings → HackMD**: paste token → check with `GET /v1/me` → saved; shows the HackMD
  user name; **Disconnect**
- [ ] 👤 Create a HackMD API token
- ✅ A wrong token shows an error; a right one shows your HackMD name

### [ ] Step 17 — Link notes
- [x] 🤖 In the note's menu: **Link HackMD note** (pick from your notes, with search) or **Create in
  HackMD** (sends the current local note)
- [x] 🤖 **Unlink**: copies the HackMD text into the local note, then stops syncing
- [x] 🤖 **Open in HackMD** (opens the browser)
- ✅ Create in HackMD → the note appears in your HackMD account

### [ ] Step 18 — Sync with HackMD
- [x] 🤖 Load from HackMD when the video opens; save with `PATCH /v1/notes/<id>` on autosave
- [x] 🤖 Changed on HackMD meanwhile → show both versions: **Keep mine / Take HackMD's**
- [x] 🤖 Offline or token revoked → a clear message; the text is kept locally and sent later
- [x] 🤖 Tests: normal save, conflict, offline, token revoked
- [x] 👤 Release `v0.3.0`
- ✅ Edit in the app → shows on HackMD; edit on HackMD, reopen the video → the app shows it

## Phase 7 — YouTube account (optional)

**Rules**
- The only Google sign-in in the app, and only for importing playlists. The app works without it.
- Google Cloud OAuth client of type **Desktop app**; sign-in opens the browser and returns to the
  app on a `127.0.0.1` port (loopback + PKCE). Only the `youtube.readonly` scope.
- The consent screen stays in *Testing* with you as the only test user, so Google doesn't have to
  verify the app. Note: in Testing, refresh tokens expire after 7 days, so you reconnect then.
- The refresh token is stored in Credential Manager.

### [x] Step 19 — Connect YouTube
- [x] 👤 Create a Google Cloud project, enable **YouTube Data API v3**, consent screen (External,
  Testing, yourself as test user), **Desktop** OAuth client
- [x] 🤖 **Settings → YouTube → Connect**: browser sign-in, loopback redirect, token refresh in
  Rust, retry once on 401
- ✅ Connect → Settings shows your channel name; still works an hour later

### [x] Step 20 — Import a playlist as a lesson
- [x] 🤖 **Import playlist**: your playlists, or paste a playlist link
- [x] 🤖 Creates a lesson with all videos in order, each with a new note
- [x] 🤖 Importing the same playlist again only adds videos that are new
- ✅ Import a playlist of 10 videos → a lesson with 10 videos in the same order

## Phase 8 — Progress & search

### [x] Step 21 — Watch progress
- [x] 🤖 Remember the last position per video; opening it again continues there
- [x] 🤖 Mark a video **Done** (also automatically near the end); lesson cards show "3 / 10 done"
- ✅ Stop halfway, restart the app, reopen → continues at the same place

### [x] Step 22 — Search notes
- [x] 🤖 **Search** page: across all notes and video titles (SQLite FTS5)
- [x] 🤖 Result → opens the video with its note; the found words are highlighted
- [x] 👤 Release `v0.4.0`
- ✅ Search a word from a note → that video is found

## Phase 9 — Study calendar

A **Calendar** page: looking back, what you learned each day; looking ahead, what you plan to
study and whether you're on track. Days are local days (Windows time zone); weeks start on
Monday.

The app doesn't keep a history yet (it knows *that* a video is done, not *when*). So Step 23
starts a study log; what happened before it can only be partly filled in (chat questions have
dates; for notes only the last change is known).

### [x] Step 23 — Study log
- [x] 🤖 Migration: `study_log` — one row per day and video: seconds watched, note edits,
  AI questions, finished that day; `lesson_items.done_at`
- [x] 🤖 Recorded on the way: watch time from the progress check (only while playing), a note
  save counts as an edit, an AI question, a video marked done (and un-done)
- [x] 🤖 Filled in once from what exists: chat questions by their date, each note's last change,
  done videos without a date are left out (shown as "done earlier")
- ✅ Watch 10 minutes and write in the note → today's log shows about 10 minutes, 1 note
  edited; restart the app → still there

### [x] Step 24 — Calendar: what I learned
- [x] 🤖 **Calendar** in the side bar: a month view; each day colored by study time (none,
  a little, more, a lot), today marked; ← → for other months, **Today** to come back
- [x] 🤖 Click a day → what you did: videos watched (time) and finished, notes changed, questions
  asked, grouped by lesson; each opens the video with its note
- [x] 🤖 Totals for the week and the month (time, videos finished) and the **streak** (days in a
  row with study)
- ✅ The days you studied this week are colored; clicking today lists the videos you watched

### [x] Step 25 — Plan study days
- [x] 🤖 Migration: `study_plans` — a day, a lesson, the videos planned (or "the next N videos"),
  an optional note, an optional time goal in minutes
- [x] 🤖 Click a future day (or today) → **Plan**: pick a lesson and its videos; plans show on
  the calendar in the lesson's color
- [x] 🤖 A plan counts as done when its videos are done (any day up to then); past plans not done
  are shown as missed, with **Move to today**
- [x] 🤖 **Today** at the top of the Lessons page: today's planned videos with progress; click to
  continue
- ✅ Plan two videos for tomorrow → they show on the calendar; finish them → the plan is done

### [x] Step 26 — Schedule a whole lesson
- [x] 🤖 **Plan this lesson** (lesson page): start date, study days of the week, videos per day
  → spreads the videos that aren't done over the days; preview before saving
- [x] 🤖 Behind schedule → **Re-plan** moves what's left from the next study day on
- [x] 🤖 Lesson cards show the planned finish date and "on track" / "2 days behind"
- [x] 👤 Release `v0.6.0`
- ✅ Plan a 10-video lesson, 2 per day on weekdays → it ends 5 study days later; skip a day →
  "1 day behind", Re-plan → the end moves

## Phase 10 — MCP server & AI note

Lets AI clients on this PC (Claude Code, Claude Desktop, …) use your lessons, notes and study log
through **MCP** (Model Context Protocol), e.g. "quiz me on what I studied this week". The questions
and quizzes are kept in an **AI note** per video, and the app shows whether a lesson is understood.

A small separate Rust program (official SDK, `rmcp`), installed with the app. The client starts it
and talks to it over stdio: no network port, and it works while the app is closed. The AI note has
its own tables, so logging to it never touches your own notes or the HackMD sync. Changing your
notes and videos is a step of its own, because the app must notice those changes.

**Privacy:** whatever a tool returns goes to the AI service behind the client. The server never
reads the Credential Manager, so keys and tokens stay out of reach.

**Known limits** (accepted for now, see *Later*)
- Logging isn't guaranteed: the server can't see the conversation, only what the AI sends it. The
  tool instructions ask the AI to log every question and quiz answer, but it may miss some.
- "Understood" is a hint, not proof: the AI writes and marks the quiz, so it can be wrong. You can
  delete an entry or override the hint.

### [ ] Step 27 — MCP server: read & log
- [ ] 🤖 Migration: the AI note's tables — questions (video, question, short answer) and quiz
  results (video, quiz question, your answer, right or wrong, what to review), with their time
- [ ] 🤖 `learninglist-mcp`: opens the app's database; a clear error when there is no database yet,
  or its version doesn't match the server's; only the app runs migrations
- [ ] 🤖 Read: `list_lessons`, `get_lesson` (videos and progress), `get_note`, `search_notes` (the
  same results as the Search page), `get_study_log`, `get_ai_note` (e.g. to quiz weak points again)
- [ ] 🤖 Log: `log_question`, `log_quiz_result`; they only add to the AI note
- [ ] 🤖 Tests against a database made with the app's migrations, also while the app has it open;
  built in CI
- ✅ With the app closed, let Claude Code quiz you on a video → every answer is in the database,
  and your own note is unchanged

### [ ] Step 28 — Install & connect
- [ ] 🤖 The installer includes the server; an app update also works while a client is using it
- [ ] 🤖 Settings → **AI clients (MCP)**: the setup for Claude Code and Claude Desktop with a
  **Copy** button, and a note on what is shared
- [ ] 👤 Add it to your AI client
- ✅ Install a build, paste the copied setup → the client lists your lessons

### [ ] Step 29 — AI note & "understood" hint
- [ ] 🤖 **AI note** on the watch page, beside your own note: questions, quiz results and weak
  points; also the questions from the app's own AI chat; an entry can be deleted
- [ ] 🤖 New entries appear when you come back to the app, without a restart
- [ ] 🤖 Hint per video, worked out by the app from the quiz results (not decided by the AI):
  **Not checked** (no quiz yet), **Needs review** (with the weak points), **Understood** (at least
  3 different quiz questions, 80% or more of their latest answers right); asking questions never
  lowers it; you can override it
- [ ] 🤖 A lesson is **completely understood** when all its videos are done and understood; shown
  on the lesson card and the lesson page
- [ ] 👤 Release `v0.7.0`
- ✅ Answer a quiz wrong → "Needs review" with the weak point; answer it right later → "Understood";
  with all videos done and understood, the lesson card says so

### [ ] Step 30 — MCP: change notes and videos (optional)
- [ ] 🤖 Decide first: the server writes to the database itself, or asks the running app to do it
  (keeps the rules in `src/data/` in one place, but the app must be open)
- [ ] 🤖 Off by default; turned on in Settings
- [ ] 🤖 `append_to_note`, `add_video`, `mark_done`; nothing that deletes or replaces text
- [ ] 🤖 An open note shows the added text and never overwrites it; HackMD notes are marked as not
  synced yet; changes count in the study log
- [ ] 👤 Release `v0.8.0`
- ✅ With a note open in the app, let Claude add a line to it → it appears, and what you type next
  keeps it; with changes turned off, the tools aren't offered

## Minor features

- [x] Dark / light / system theme
- [x] Keyboard shortcuts on the watch page (play/pause, insert time, next video)
- [x] Export a lesson as one Markdown file (all notes in order)
- [ ] Auto-update from GitHub Releases (`tauri-plugin-updater`)

## Later

- [ ] Paste a transcript per video, for better answers
- [ ] Claude as a second, paid AI provider (Anthropic API key; better answers, about $1–2 per 100
  questions) if Gemini's free tier isn't enough
- [ ] Export as PDF
- [ ] Study reminders: a Windows notification at a chosen time when today has a plan (Phase 9)
- [ ] AI note: catch questions and quiz answers the AI forgot to log (Phase 10 limit), e.g. the AI
  sends the whole quiz at the end and the app shows how many answers are missing
- [ ] "Understood" hint: make it more reliable (Phase 10 limit), e.g. ask again after some days, or
  quizzes made and marked in the app
