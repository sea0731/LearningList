-- 0006: the study log, for the calendar. Never edit this file after it has been released.

-- What was done with a video on a day. `day` is the local date (YYYY-MM-DD).
CREATE TABLE study_log (
  day             TEXT NOT NULL,
  lesson_item_id  TEXT NOT NULL REFERENCES lesson_items (id) ON DELETE CASCADE,
  -- Seconds the video played that day
  watched_seconds INTEGER NOT NULL DEFAULT 0,
  -- Times the note was saved that day
  note_edits      INTEGER NOT NULL DEFAULT 0,
  -- Questions asked to the AI about the video that day
  questions       INTEGER NOT NULL DEFAULT 0,
  -- 1 when the video was marked done that day
  finished        INTEGER NOT NULL DEFAULT 0 CHECK (finished IN (0, 1)),
  PRIMARY KEY (day, lesson_item_id)
);

CREATE INDEX study_log_by_item ON study_log (lesson_item_id);

-- When the video was marked done (NULL: not done, or done before this migration).
ALTER TABLE lesson_items ADD COLUMN done_at TEXT;

-- What can be filled in from before: questions asked about a video, on the local day they were
-- asked. (Note changes are filled in by the app, which can tell an untouched note.)
INSERT INTO study_log (day, lesson_item_id, questions)
  SELECT date(m.created_at, 'localtime'), t.lesson_item_id, COUNT(*)
  FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id
  WHERE m.role = 'user' AND t.lesson_item_id IS NOT NULL
  GROUP BY 1, 2;
