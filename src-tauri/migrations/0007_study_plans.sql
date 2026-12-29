-- 0007: study plans, for the calendar. Never edit this file after it has been released.

-- A plan: study some videos of a lesson on a day (the local date, YYYY-MM-DD).
CREATE TABLE study_plans (
  id          TEXT PRIMARY KEY,
  day         TEXT NOT NULL,
  lesson_id   TEXT NOT NULL REFERENCES lessons (id) ON DELETE CASCADE,
  note        TEXT NOT NULL DEFAULT '',
  -- Optional goal: minutes to study
  minutes     INTEGER CHECK (minutes IS NULL OR minutes > 0),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE INDEX study_plans_by_day ON study_plans (day);
CREATE INDEX study_plans_by_lesson ON study_plans (lesson_id);

-- The videos of a plan, in the order they were planned.
CREATE TABLE study_plan_items (
  plan_id         TEXT NOT NULL REFERENCES study_plans (id) ON DELETE CASCADE,
  lesson_item_id  TEXT NOT NULL REFERENCES lesson_items (id) ON DELETE CASCADE,
  position        INTEGER NOT NULL,
  PRIMARY KEY (plan_id, lesson_item_id)
);

CREATE INDEX study_plan_items_by_item ON study_plan_items (lesson_item_id);
