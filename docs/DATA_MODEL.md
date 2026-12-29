# Data model

One SQLite file: `%APPDATA%\com.sea0731.learninglist\learninglist.db` (WAL journal mode).
Tables are created by numbered migrations in `src-tauri/migrations/`; the SQL plugin runs pending
ones when the app opens the database and records them in `_sqlx_migrations`.

```
lessons 1 ──< lesson_items 1 ──< chat_threads 1 ──< chat_messages
   │                                  ▲
   └──────────────< ──────────────────┘   (a thread without lesson_item_id = whole-lesson chat)

lesson_items 1 ──< study_log (one row per video per day)
lessons 1 ──< study_plans 1 ──< study_plan_items >── 1 lesson_items
lessons 1 ── 0..1 lesson_schedules

settings (key → value)
```

Deleting a lesson deletes its videos, their notes and all chats (`ON DELETE CASCADE`).
Deleting a video deletes its note, its chats and its study log rows.

## Conventions

- `id`: UUID text, made in the UI (`newId()`)
- Times: ISO 8601 text in UTC, e.g. `2026-12-26T10:00:00.000Z` (`now()`)
- Booleans: `INTEGER` 0 / 1
- Column names `snake_case`; the TypeScript types use `camelCase` (mapped in `src/data/*.ts`)

## Tables

### `lessons`
| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | |
| `title` | TEXT | required, trimmed |
| `description` | TEXT | `''` if none |
| `last_opened_at` | TEXT? | lessons list is sorted by this (or `created_at`), newest first |
| `youtube_playlist_id` | TEXT? | the YouTube playlist it was imported from; importing it again adds only new videos (migration 0003) |
| `created_at`, `updated_at` | TEXT | |

### `lesson_items` — a video and its note
| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | |
| `lesson_id` | TEXT → `lessons` | cascade delete |
| `position` | INTEGER | order in the lesson, 0-based |
| `youtube_video_id` | TEXT | the 11-character id |
| `video_title`, `channel` | TEXT | from YouTube oEmbed |
| `meta_fetched` | 0 / 1 | 0 = title not fetched yet (offline); retried later |
| `note_source` | `'local'` / `'hackmd'` | Phase 6 |
| `note_markdown` | TEXT | the note (for HackMD notes: the last loaded / saved text) |
| `hackmd_note_id`, `hackmd_seen_at` | TEXT? | Phase 6 |
| `hackmd_base` | TEXT? | HackMD's text at the last sync (migration 0002) |
| `hackmd_dirty` | 0 / 1 | 1 = changes not sent to HackMD yet (migration 0002) |
| `last_position` | REAL | seconds where the video was left; 0 after it was watched to the end (migration 0004) |
| `done` | 0 / 1 | watched: marked by hand, or automatically at 95% (migration 0004) |
| `done_at` | TEXT? | when it was marked done; NULL when not done (migration 0006) |
| `created_at`, `updated_at` | TEXT | |

The note is a column of the video's row: **one video ↔ one note** by construction.

### `chat_threads`, `chat_messages` (Phase 5)
| Column | Type | Notes |
|---|---|---|
| `chat_threads.lesson_id` | TEXT → `lessons` | cascade |
| `chat_threads.lesson_item_id` | TEXT? → `lesson_items` | cascade; NULL = whole lesson |
| `chat_messages.thread_id` | TEXT → `chat_threads` | cascade |
| `chat_messages.role` | `'user'` / `'assistant'` | |
| `chat_messages.content` | TEXT | Markdown |

### `search_index` — full-text search (FTS5, migration 0005)
A copy of every video's `video_title` and `note_markdown`, keyed by `item_id`, kept up to date
by triggers on `lesson_items` (insert, update of title/note, delete, also a lesson's cascade
delete). The `trigram` tokenizer finds any part of a word of 3+ characters in any language;
`src/data/search.ts` looks up shorter words with `LIKE`. Keyed by id, not rowid, because
`VACUUM` (backups) may renumber rowids.

### `study_log` — what was studied each day (migration 0006)
One row per local day (`day`, `YYYY-MM-DD`) and video (`lesson_item_id`, cascade). The calendar
reads it.

| Column | Type | Notes |
|---|---|---|
| `watched_seconds` | INTEGER | time the video was playing, written every 30 s and when leaving it |
| `note_edits` | INTEGER | note saves |
| `questions` | INTEGER | questions asked the AI about this video |
| `finished` | 0 / 1 | the video was marked done that day (reset when it's marked not done) |

Every counter is added with one `INSERT … ON CONFLICT DO UPDATE`. The migration fills
`questions` from earlier chats; on first start the app also logs each filled-in note on the day
it was last changed (setting `studyLogNotesFilled`, `src/features/calendar/fillStudyLog.ts`).

### `study_plans`, `study_plan_items` — planned study days (migration 0007)
A plan is a local `day`, a lesson (`lesson_id`, cascade), an optional `note` and an optional
goal in `minutes`. `study_plan_items` holds its videos (`plan_id`, `lesson_item_id`, both cascade)
with their `position` in the plan. Both are written by `src/data/studyPlans.ts`; the videos in
one statement from a JSON list, keeping only videos of the plan's lesson.

A plan's state isn't stored: it is **done** when all its videos are done on or before its day
(by `done_at`; a video done before the study log has no date and counts), **missed** when its day
has passed, else **planned** (`planStatus`).

### `lesson_schedules` — a whole lesson planned (migration 0008)
One row per lesson (`lesson_id`, cascade): `start_day`, `weekdays` (`'0,1,2,3,4'`, 0 = Monday) and
`per_day` videos. The plans it makes have `study_plans.from_schedule = 1`; planning again (or
**Re-plan**) deletes those not done and spreads the videos not done from the new start
(`src/features/calendar/schedule.ts`). Plans made by hand are never touched.

### `settings`
Small values such as the backup folder. **Secrets never go here** (they're in Windows Credential
Manager). Keys are listed in `SettingKey` in `src/data/settings.ts`.

## Code

| File | What |
|---|---|
| `src/data/db.ts` | `Db` interface (`execute`, `select`, `$1` parameters), `newId`, `now` |
| `src/data/tauriDb.ts` | `Db` on top of `@tauri-apps/plugin-sql` |
| `src/data/lessons.ts`, `lessonItems.ts`, `settings.ts`, `studyLog.ts`, `studyPlans.ts`, `lessonSchedules.ts`, … | Repositories, one per table |
| `src/app/DataProvider.tsx` | Gives pages the repositories: `const { lessons } = useData()` |
| `src/test/memoryDb.ts` | In-memory SQLite (Node's `node:sqlite`) with the real migrations, for tests |

## Rules

- **One statement per write.** The plugin keeps a pool of connections, so `BEGIN … COMMIT` over
  several calls may run on different connections. Multi-row changes are written as one statement
  (e.g. `reorder` uses `UPDATE … SET position = CASE id … END`).
- **Never edit a released migration.** Add `0002_….sql` and register it in
  `src-tauri/src/db.rs`; a Rust test checks that every file is registered in order.
- Backups use `VACUUM INTO` (consistent even in WAL mode), not a file copy.

## Backups

| What | Where / how |
|---|---|
| Folder | `settings.backupFolder`, default `%APPDATA%\com.sea0731.learninglist\backups` |
| Back up now | `learninglist-YYYYMMDD-HHMMSS.db`, never deleted automatically |
| Automatic | on start, once a day if there's at least one lesson: `learninglist-auto-….db`, last 7 kept |
| Restore | Rust checks the file is SQLite, copies it to `learninglist.db.restore`; the UI closes the database and restarts the app; at start (before the database opens) it's swapped in and the old database is kept as `learninglist.db.before-restore` |

Code: `src/features/settings/backup.ts` (UI side), `src-tauri/src/backup.rs` (files, restore).
