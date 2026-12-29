-- 0003: lessons imported from a YouTube playlist. Never edit this file after it has been released.

-- The playlist a lesson was imported from, so importing it again only adds the new videos.
ALTER TABLE lessons ADD COLUMN youtube_playlist_id TEXT;

CREATE INDEX idx_lessons_playlist ON lessons (youtube_playlist_id);
