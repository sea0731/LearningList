-- 0002: what HackMD sync needs. Never edit this file after it has been released.

-- The note's text as it was on HackMD at the last sync (load or save). If HackMD's text now
-- differs from it, the note was changed on HackMD meanwhile.
ALTER TABLE lesson_items ADD COLUMN hackmd_base TEXT;

-- 1 when the app's copy has changes not sent to HackMD yet (offline, token revoked, …).
ALTER TABLE lesson_items ADD COLUMN hackmd_dirty INTEGER NOT NULL DEFAULT 0 CHECK (hackmd_dirty IN (0, 1));
