-- 0008: a lesson's study schedule. Never edit this file after it has been released.

-- How a whole lesson is planned: from a day, on some days of the week, some videos a day.
CREATE TABLE lesson_schedules (
  lesson_id   TEXT PRIMARY KEY REFERENCES lessons (id) ON DELETE CASCADE,
  start_day   TEXT NOT NULL,
  -- Days of the week, 0 = Monday … 6 = Sunday, e.g. '0,1,2,3,4'
  weekdays    TEXT NOT NULL,
  per_day     INTEGER NOT NULL CHECK (per_day > 0),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

-- 1 for plans made by a lesson's schedule (re-planning replaces those not done yet).
ALTER TABLE study_plans ADD COLUMN from_schedule INTEGER NOT NULL DEFAULT 0
  CHECK (from_schedule IN (0, 1));
