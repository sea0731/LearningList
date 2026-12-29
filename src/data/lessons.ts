import { newId, now, type Db } from "./db";

export interface Lesson {
  id: string;
  title: string;
  description: string;
  lastOpenedAt: string | null;
  /** The YouTube playlist the lesson was imported from, if any. */
  youtubePlaylistId: string | null;
  createdAt: string;
  updatedAt: string;
  /** Number of videos in the lesson. */
  videoCount: number;
  /** Number of videos marked done. */
  doneCount: number;
}

interface LessonRow {
  id: string;
  title: string;
  description: string;
  last_opened_at: string | null;
  youtube_playlist_id: string | null;
  created_at: string;
  updated_at: string;
  video_count: number;
  done_count: number | null;
}

const toLesson = (r: LessonRow): Lesson => ({
  id: r.id,
  title: r.title,
  description: r.description,
  lastOpenedAt: r.last_opened_at,
  youtubePlaylistId: r.youtube_playlist_id,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  videoCount: Number(r.video_count),
  doneCount: Number(r.done_count ?? 0),
});

const SELECT = `
  SELECT l.*,
    (SELECT COUNT(*) FROM lesson_items i WHERE i.lesson_id = l.id) AS video_count,
    (SELECT SUM(i.done) FROM lesson_items i WHERE i.lesson_id = l.id) AS done_count
  FROM lessons l`;

function cleanTitle(title: string): string {
  const t = title.trim();
  if (!t) throw new Error("A lesson needs a title");
  return t;
}

export function lessonsRepo(db: Db) {
  return {
    /** All lessons, most recently opened (or created) first. */
    async list(): Promise<Lesson[]> {
      const rows = await db.select<LessonRow>(
        `${SELECT} ORDER BY COALESCE(l.last_opened_at, l.created_at) DESC, l.title`,
      );
      return rows.map(toLesson);
    },

    async get(id: string): Promise<Lesson | null> {
      const rows = await db.select<LessonRow>(`${SELECT} WHERE l.id = $1`, [id]);
      return rows[0] ? toLesson(rows[0]) : null;
    },

    /** The lesson imported from this YouTube playlist (the oldest one, if several). */
    async findByPlaylist(playlistId: string): Promise<Lesson | null> {
      const rows = await db.select<LessonRow>(
        `${SELECT} WHERE l.youtube_playlist_id = $1 ORDER BY l.created_at LIMIT 1`,
        [playlistId],
      );
      return rows[0] ? toLesson(rows[0]) : null;
    },

    async create(input: {
      title: string;
      description?: string;
      youtubePlaylistId?: string;
    }): Promise<Lesson> {
      const id = newId();
      const time = now();
      await db.execute(
        `INSERT INTO lessons (id, title, description, youtube_playlist_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $5)`,
        [
          id,
          cleanTitle(input.title),
          input.description?.trim() ?? "",
          input.youtubePlaylistId ?? null,
          time,
        ],
      );
      return (await this.get(id))!;
    },

    async update(id: string, changes: { title?: string; description?: string }): Promise<void> {
      const current = await this.get(id);
      if (!current) throw new Error("Lesson not found");
      await db.execute(
        `UPDATE lessons SET title = $2, description = $3, updated_at = $4 WHERE id = $1`,
        [
          id,
          changes.title !== undefined ? cleanTitle(changes.title) : current.title,
          changes.description !== undefined ? changes.description.trim() : current.description,
          now(),
        ],
      );
    },

    /** Deletes the lesson with all its videos, notes and chats. */
    async remove(id: string): Promise<void> {
      await db.execute(`DELETE FROM lessons WHERE id = $1`, [id]);
    },

    async markOpened(id: string): Promise<void> {
      await db.execute(`UPDATE lessons SET last_opened_at = $2 WHERE id = $1`, [id, now()]);
    },
  };
}

export type LessonsRepo = ReturnType<typeof lessonsRepo>;
