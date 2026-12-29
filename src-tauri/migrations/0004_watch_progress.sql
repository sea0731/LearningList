-- 0004: watch progress. Never edit this file after it has been released.

-- Where the video was left, in seconds; opening it again continues there.
ALTER TABLE lesson_items ADD COLUMN last_position REAL NOT NULL DEFAULT 0;

-- 1 when the video was watched (marked by hand, or automatically near the end).
ALTER TABLE lesson_items ADD COLUMN done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1));
