-- 0001: first tables. Never edit this file after it has been released: add a new migration.
-- Times are ISO 8601 text in UTC (e.g. 2026-12-26T10:00:00.000Z); ids are UUIDs.

CREATE TABLE lessons (
  id             TEXT PRIMARY KEY NOT NULL,
  title          TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  last_opened_at TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

-- One row per video in a lesson. The video's note lives on the same row, so a video always has
-- exactly one note.
CREATE TABLE lesson_items (
  id               TEXT PRIMARY KEY NOT NULL,
  lesson_id        TEXT NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
  position         INTEGER NOT NULL,
  youtube_video_id TEXT NOT NULL,
  video_title      TEXT NOT NULL,
  channel          TEXT NOT NULL DEFAULT '',
  -- 0 until title and channel were fetched from YouTube (retried later if offline)
  meta_fetched     INTEGER NOT NULL DEFAULT 0 CHECK (meta_fetched IN (0, 1)),
  note_source      TEXT NOT NULL DEFAULT 'local' CHECK (note_source IN ('local', 'hackmd')),
  note_markdown    TEXT NOT NULL DEFAULT '',
  hackmd_note_id   TEXT,
  hackmd_seen_at   TEXT,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);

CREATE INDEX lesson_items_by_lesson ON lesson_items (lesson_id, position);

-- Chats with Claude (Phase 5). lesson_item_id is NULL for a "whole lesson" chat.
CREATE TABLE chat_threads (
  id             TEXT PRIMARY KEY NOT NULL,
  lesson_id      TEXT NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
  lesson_item_id TEXT REFERENCES lesson_items (id) ON DELETE CASCADE,
  title          TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

CREATE INDEX chat_threads_by_item ON chat_threads (lesson_item_id, updated_at);

CREATE TABLE chat_messages (
  id         TEXT PRIMARY KEY NOT NULL,
  thread_id  TEXT NOT NULL REFERENCES chat_threads (id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content    TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX chat_messages_by_thread ON chat_messages (thread_id, created_at);

-- Small app settings, e.g. the backup folder. Secrets never go here.
CREATE TABLE settings (
  key   TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
