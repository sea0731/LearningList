import type { Db } from "./db";

/** The local date as YYYY-MM-DD (the day the user sees on their clock). */
export function localDay(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** What was done with one video on one day. */
export interface DayActivity {
  itemId: string;
  lessonId: string;
  lessonTitle: string;
  videoTitle: string;
  youtubeVideoId: string;
  watchedSeconds: number;
  noteEdits: number;
  questions: number;
  finished: boolean;
}

/** One day, summed over all videos. */
export interface DayTotal {
  day: string;
  watchedSeconds: number;
  noteEdits: number;
  questions: number;
  videosFinished: number;
  /** Videos with anything done that day */
  videos: number;
}

type Counter = "watched_seconds" | "note_edits" | "questions";

/** A row where something was done (marking a video not done can leave a row of zeros). */
const DID_SOMETHING = "(watched_seconds > 0 OR note_edits > 0 OR questions > 0 OR finished = 1)";

export function studyLogRepo(db: Db) {
  /** Adds `amount` to a counter of the video's row for the day (made when missing). */
  async function bump(counter: Counter, itemId: string, amount: number, day: string) {
    if (!(amount > 0)) return;
    await db.execute(
      `INSERT INTO study_log (day, lesson_item_id, ${counter}) VALUES ($1, $2, $3)
       ON CONFLICT (day, lesson_item_id) DO UPDATE SET ${counter} = ${counter} + excluded.${counter}`,
      [day, itemId, Math.round(amount)],
    );
  }

  return {
    /** Seconds the video played. */
    addWatch: (itemId: string, seconds: number, day = localDay()) =>
      bump("watched_seconds", itemId, seconds, day),
    /** The note was saved. */
    addNoteEdit: (itemId: string, day = localDay()) => bump("note_edits", itemId, 1, day),
    /** A question was asked to the AI about the video. */
    addQuestion: (itemId: string, day = localDay()) => bump("questions", itemId, 1, day),

    /** What was done on `day`, by lesson and in the lessons' order. */
    async onDay(day: string): Promise<DayActivity[]> {
      const rows = await db.select<{
        lesson_item_id: string;
        lesson_id: string;
        lesson_title: string;
        video_title: string;
        youtube_video_id: string;
        watched_seconds: number;
        note_edits: number;
        questions: number;
        finished: number;
      }>(
        `SELECT s.lesson_item_id, i.lesson_id, l.title AS lesson_title, i.video_title,
                i.youtube_video_id, s.watched_seconds, s.note_edits, s.questions, s.finished
         FROM study_log s
         JOIN lesson_items i ON i.id = s.lesson_item_id
         JOIN lessons l ON l.id = i.lesson_id
         WHERE s.day = $1 AND ${DID_SOMETHING}
         ORDER BY l.title, i.position`,
        [day],
      );
      return rows.map((r) => ({
        itemId: r.lesson_item_id,
        lessonId: r.lesson_id,
        lessonTitle: r.lesson_title,
        videoTitle: r.video_title,
        youtubeVideoId: r.youtube_video_id,
        watchedSeconds: Number(r.watched_seconds),
        noteEdits: Number(r.note_edits),
        questions: Number(r.questions),
        finished: Number(r.finished) === 1,
      }));
    },

    /** Totals per day from `from` to `to` (both included); days without anything are left out. */
    async totals(from: string, to: string): Promise<DayTotal[]> {
      const rows = await db.select<{
        day: string;
        watched: number;
        edits: number;
        questions: number;
        finished: number;
        videos: number;
      }>(
        `SELECT day, SUM(watched_seconds) AS watched, SUM(note_edits) AS edits,
                SUM(questions) AS questions, SUM(finished) AS finished, COUNT(*) AS videos
         FROM study_log WHERE day BETWEEN $1 AND $2 AND ${DID_SOMETHING}
         GROUP BY day ORDER BY day`,
        [from, to],
      );
      return rows.map((r) => ({
        day: r.day,
        watchedSeconds: Number(r.watched),
        noteEdits: Number(r.edits),
        questions: Number(r.questions),
        videosFinished: Number(r.finished),
        videos: Number(r.videos),
      }));
    },

    /** Days with any study up to `to`, newest first (at most `limit`): for the streak. */
    async studyDays(to: string, limit = 400): Promise<string[]> {
      const rows = await db.select<{ day: string }>(
        `SELECT DISTINCT day FROM study_log WHERE day <= $1 AND ${DID_SOMETHING}
         ORDER BY day DESC LIMIT $2`,
        [to, limit],
      );
      return rows.map((r) => r.day);
    },
  };
}

export type StudyLogRepo = ReturnType<typeof studyLogRepo>;
