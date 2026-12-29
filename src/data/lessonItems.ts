import { newId, now, type Db } from "./db";
import { localDay } from "./studyLog";

export type NoteSource = "local" | "hackmd";

/** A video in a lesson, together with its note. */
export interface LessonItem {
  id: string;
  lessonId: string;
  position: number;
  youtubeVideoId: string;
  videoTitle: string;
  channel: string;
  /** False until title and channel were fetched from YouTube. */
  metaFetched: boolean;
  noteSource: NoteSource;
  noteMarkdown: string;
  hackmdNoteId: string | null;
  hackmdSeenAt: string | null;
  /** HackMD's text at the last sync; HackMD changed meanwhile if its text now differs. */
  hackmdBase: string | null;
  /** The app's copy has changes not sent to HackMD yet. */
  hackmdDirty: boolean;
  /** Where the video was left, in seconds. */
  lastPosition: number;
  /** Watched (by hand, or automatically near the end). */
  done: boolean;
  /** When it was marked done; null if not done, or done before the study log existed. */
  doneAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ItemRow {
  id: string;
  lesson_id: string;
  position: number;
  youtube_video_id: string;
  video_title: string;
  channel: string;
  meta_fetched: number;
  note_source: NoteSource;
  note_markdown: string;
  hackmd_note_id: string | null;
  hackmd_seen_at: string | null;
  hackmd_base: string | null;
  hackmd_dirty: number;
  last_position: number;
  done: number;
  done_at: string | null;
  created_at: string;
  updated_at: string;
}

const toItem = (r: ItemRow): LessonItem => ({
  id: r.id,
  lessonId: r.lesson_id,
  position: Number(r.position),
  youtubeVideoId: r.youtube_video_id,
  videoTitle: r.video_title,
  channel: r.channel,
  metaFetched: Number(r.meta_fetched) === 1,
  noteSource: r.note_source,
  noteMarkdown: r.note_markdown,
  hackmdNoteId: r.hackmd_note_id,
  hackmdSeenAt: r.hackmd_seen_at,
  hackmdBase: r.hackmd_base,
  hackmdDirty: Number(r.hackmd_dirty) === 1,
  lastPosition: Number(r.last_position),
  done: Number(r.done) === 1,
  doneAt: r.done_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export interface NewItem {
  lessonId: string;
  youtubeVideoId: string;
  videoTitle: string;
  channel?: string;
  metaFetched: boolean;
  noteMarkdown: string;
}

export function lessonItemsRepo(db: Db) {
  return {
    /** The lesson's videos in their order. */
    async listByLesson(lessonId: string): Promise<LessonItem[]> {
      const rows = await db.select<ItemRow>(
        `SELECT * FROM lesson_items WHERE lesson_id = $1 ORDER BY position, created_at`,
        [lessonId],
      );
      return rows.map(toItem);
    },

    async get(id: string): Promise<LessonItem | null> {
      const rows = await db.select<ItemRow>(`SELECT * FROM lesson_items WHERE id = $1`, [id]);
      return rows[0] ? toItem(rows[0]) : null;
    },

    /** Adds a video at the end of the lesson, with its note. */
    async add(input: NewItem): Promise<LessonItem> {
      const id = newId();
      const time = now();
      // One statement, so the position can't clash with another insert
      await db.execute(
        `INSERT INTO lesson_items
           (id, lesson_id, position, youtube_video_id, video_title, channel, meta_fetched,
            note_markdown, created_at, updated_at)
         VALUES ($1, $2,
           (SELECT COALESCE(MAX(position), -1) + 1 FROM lesson_items WHERE lesson_id = $2),
           $3, $4, $5, $6, $7, $8, $8)`,
        [
          id,
          input.lessonId,
          input.youtubeVideoId,
          input.videoTitle,
          input.channel ?? "",
          input.metaFetched ? 1 : 0,
          input.noteMarkdown,
          time,
        ],
      );
      return (await this.get(id))!;
    },

    /** Remembers where the video was left. Not a change of the item: `updated_at` stays. */
    async savePosition(id: string, seconds: number): Promise<void> {
      const value = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds * 10) / 10) : 0;
      await db.execute(`UPDATE lesson_items SET last_position = $2 WHERE id = $1`, [id, value]);
    },

    /**
     * Marks the video watched, or not. The study log notes it on `day` (today); un-done, the
     * video no longer counts as finished on any day.
     */
    async setDone(id: string, done: boolean, day = localDay()): Promise<void> {
      if (done) {
        await db.execute(`UPDATE lesson_items SET done = 1, done_at = $2 WHERE id = $1`, [
          id,
          now(),
        ]);
        await db.execute(
          `INSERT INTO study_log (day, lesson_item_id, finished) VALUES ($1, $2, 1)
           ON CONFLICT (day, lesson_item_id) DO UPDATE SET finished = 1`,
          [day, id],
        );
      } else {
        await db.execute(`UPDATE lesson_items SET done = 0, done_at = NULL WHERE id = $1`, [id]);
        await db.execute(`UPDATE study_log SET finished = 0 WHERE lesson_item_id = $1`, [id]);
      }
    },

    /** Stores the title and channel fetched from YouTube. */
    async updateMeta(id: string, meta: { videoTitle: string; channel: string }): Promise<void> {
      await db.execute(
        `UPDATE lesson_items
         SET video_title = $2, channel = $3, meta_fetched = 1, updated_at = $4
         WHERE id = $1`,
        [id, meta.videoTitle, meta.channel, now()],
      );
    },

    async updateNote(id: string, markdown: string): Promise<void> {
      await db.execute(
        // A linked note now differs from HackMD's last text: it has to be sent
        `UPDATE lesson_items
         SET note_markdown = $2, updated_at = $3,
             hackmd_dirty = CASE WHEN note_source = 'hackmd' AND $2 IS NOT hackmd_base THEN 1 ELSE 0 END
         WHERE id = $1`,
        [id, markdown, now()],
      );
    },

    /**
     * Links the note to a HackMD note: from now on its text comes from HackMD (`content`, kept
     * here as a copy). `seenAt` is HackMD's lastChangedAt of that text.
     */
    async linkHackmd(
      id: string,
      link: { noteId: string; content: string; seenAt: string | null },
    ): Promise<void> {
      await db.execute(
        `UPDATE lesson_items
         SET note_source = 'hackmd', hackmd_note_id = $2, note_markdown = $3, hackmd_seen_at = $4,
             hackmd_base = $3, hackmd_dirty = 0, updated_at = $5
         WHERE id = $1`,
        [id, link.noteId, link.content, link.seenAt, now()],
      );
    },

    /** Stops syncing: the note becomes local again, with `content` as its text. */
    async unlinkHackmd(id: string, content: string): Promise<void> {
      await db.execute(
        `UPDATE lesson_items
         SET note_source = 'local', hackmd_note_id = NULL, hackmd_seen_at = NULL,
             hackmd_base = NULL, hackmd_dirty = 0, note_markdown = $2, updated_at = $3
         WHERE id = $1`,
        [id, content, now()],
      );
    },

    /**
     * HackMD now has `base` (just sent or just read). Still dirty if the copy changed meanwhile.
     */
    async markSynced(id: string, base: string, seenAt: string | null): Promise<void> {
      await db.execute(
        `UPDATE lesson_items
         SET hackmd_base = $2, hackmd_seen_at = $3,
             hackmd_dirty = CASE WHEN note_markdown = $2 THEN 0 ELSE 1 END
         WHERE id = $1`,
        [id, base, seenAt],
      );
    },

    /** Replaces the app's copy with HackMD's text. */
    async takeRemote(id: string, text: string, seenAt: string | null): Promise<void> {
      await db.execute(
        `UPDATE lesson_items
         SET note_markdown = $2, hackmd_base = $2, hackmd_seen_at = $3, hackmd_dirty = 0,
             updated_at = $4
         WHERE id = $1`,
        [id, text, seenAt, now()],
      );
    },

    /**
     * Puts the lesson's videos in the given order (all of its item ids). One statement, so the
     * order is never half-changed.
     */
    async reorder(lessonId: string, orderedIds: string[]): Promise<void> {
      if (orderedIds.length === 0) return;
      const cases = orderedIds.map((_, i) => `WHEN $${i + 3} THEN ${i}`).join(" ");
      const list = orderedIds.map((_, i) => `$${i + 3}`).join(", ");
      await db.execute(
        `UPDATE lesson_items SET position = CASE id ${cases} END, updated_at = $2
         WHERE lesson_id = $1 AND id IN (${list})`,
        [lessonId, now(), ...orderedIds],
      );
    },

    /** Deletes the video, its note and its chats. */
    async remove(id: string): Promise<void> {
      await db.execute(`DELETE FROM lesson_items WHERE id = $1`, [id]);
    },
  };
}

export type LessonItemsRepo = ReturnType<typeof lessonItemsRepo>;
