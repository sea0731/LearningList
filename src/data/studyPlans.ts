import { newId, now, type Db } from "./db";
import { localDay } from "./studyLog";

/** A planned video, with how far it got. */
export interface PlannedVideo {
  itemId: string;
  videoTitle: string;
  youtubeVideoId: string;
  position: number;
  done: boolean;
  doneAt: string | null;
}

/** Study some videos of a lesson on a day. */
export interface StudyPlan {
  id: string;
  /** Local date, YYYY-MM-DD */
  day: string;
  lessonId: string;
  lessonTitle: string;
  note: string;
  /** Optional goal in minutes */
  minutes: number | null;
  /** In the order they were planned */
  videos: PlannedVideo[];
  /** Made by the lesson's schedule (re-planning replaces it unless done). */
  fromSchedule: boolean;
  createdAt: string;
}

export interface NewPlan {
  day: string;
  lessonId: string;
  itemIds: string[];
  note?: string;
  minutes?: number | null;
  fromSchedule?: boolean;
}

export type PlanStatus = "done" | "missed" | "planned";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Whether a planned video counts for its plan: done on or before the plan's day. */
export function doneInTime(video: PlannedVideo, day: string): boolean {
  if (!video.done) return false;
  // Done before the study log existed: the day isn't known, count it
  if (!video.doneAt) return true;
  return localDay(new Date(video.doneAt)) <= day;
}

/** Done when all its videos are done in time; missed when its day has passed; else planned. */
export function planStatus(plan: StudyPlan, today: string): PlanStatus {
  if (plan.videos.length > 0 && plan.videos.every((v) => doneInTime(v, plan.day))) return "done";
  return plan.day < today ? "missed" : "planned";
}

interface PlanRow {
  id: string;
  day: string;
  lesson_id: string;
  lesson_title: string;
  note: string;
  minutes: number | null;
  from_schedule: number;
  created_at: string;
}

interface VideoRow {
  plan_id: string;
  lesson_item_id: string;
  video_title: string;
  youtube_video_id: string;
  position: number;
  done: number;
  done_at: string | null;
}

export function studyPlansRepo(db: Db) {
  /** The plans chosen by `where` (on `p`), with their videos. */
  async function load(where: string, params: unknown[]): Promise<StudyPlan[]> {
    const plans = await db.select<PlanRow>(
      `SELECT p.id, p.day, p.lesson_id, l.title AS lesson_title, p.note, p.minutes, p.from_schedule, p.created_at
       FROM study_plans p JOIN lessons l ON l.id = p.lesson_id
       WHERE ${where}
       ORDER BY p.day, p.created_at`,
      params,
    );
    if (plans.length === 0) return [];
    const videos = await db.select<VideoRow>(
      `SELECT s.plan_id, s.lesson_item_id, i.video_title, i.youtube_video_id, i.position,
              i.done, i.done_at
       FROM study_plan_items s JOIN lesson_items i ON i.id = s.lesson_item_id
       WHERE s.plan_id IN (SELECT value FROM json_each($1))
       ORDER BY s.position`,
      [JSON.stringify(plans.map((p) => p.id))],
    );
    return plans.map((p) => ({
      id: p.id,
      day: p.day,
      lessonId: p.lesson_id,
      lessonTitle: p.lesson_title,
      note: p.note,
      minutes: p.minutes === null ? null : Number(p.minutes),
      fromSchedule: Number(p.from_schedule) === 1,
      createdAt: p.created_at,
      videos: videos
        .filter((v) => v.plan_id === p.id)
        .map((v) => ({
          itemId: v.lesson_item_id,
          videoTitle: v.video_title,
          youtubeVideoId: v.youtube_video_id,
          position: Number(v.position),
          done: Number(v.done) === 1,
          doneAt: v.done_at,
        })),
    }));
  }

  async function get(id: string): Promise<StudyPlan | null> {
    return (await load("p.id = $1", [id]))[0] ?? null;
  }

  return {
    /** Plans from `from` to `to` (both included), by day. */
    between: (from: string, to: string) => load("p.day BETWEEN $1 AND $2", [from, to]),

    /** All plans made by lesson schedules, by day. */
    fromSchedules: () => load("p.from_schedule = 1", []),

    /** Plans of a lesson, by day. */
    ofLesson: (lessonId: string) => load("p.lesson_id = $1", [lessonId]),

    get,

    async create(input: NewPlan): Promise<StudyPlan> {
      if (!DAY.test(input.day)) throw new Error(`Not a day: ${input.day}`);
      if (input.itemIds.length === 0) throw new Error("Pick at least one video");
      const minutes = input.minutes && input.minutes > 0 ? Math.round(input.minutes) : null;
      const id = newId();
      const at = now();
      await db.execute(
        `INSERT INTO study_plans
           (id, day, lesson_id, note, minutes, from_schedule, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7)`,
        [
          id,
          input.day,
          input.lessonId,
          input.note?.trim() ?? "",
          minutes,
          input.fromSchedule ? 1 : 0,
          at,
        ],
      );
      // Only videos of the plan's lesson; one statement for all of them
      await db.execute(
        `INSERT INTO study_plan_items (plan_id, lesson_item_id, position)
         SELECT $1, j.value, j.key FROM json_each($2) j
         JOIN lesson_items i ON i.id = j.value AND i.lesson_id = $3`,
        [id, JSON.stringify(input.itemIds), input.lessonId],
      );
      const plan = await get(id);
      if (!plan) throw new Error("The plan wasn't saved");
      return plan;
    },

    /** Moves a plan to another day (e.g. a missed plan to today). */
    async moveTo(id: string, day: string): Promise<void> {
      if (!DAY.test(day)) throw new Error(`Not a day: ${day}`);
      await db.execute("UPDATE study_plans SET day = $2, updated_at = $3 WHERE id = $1", [
        id,
        day,
        now(),
      ]);
    },

    async remove(id: string): Promise<void> {
      await db.execute("DELETE FROM study_plans WHERE id = $1", [id]);
    },

    /** Deletes several plans in one statement. */
    async removeMany(ids: string[]): Promise<void> {
      if (ids.length === 0) return;
      await db.execute("DELETE FROM study_plans WHERE id IN (SELECT value FROM json_each($1))", [
        JSON.stringify(ids),
      ]);
    },
  };
}

export type StudyPlansRepo = ReturnType<typeof studyPlansRepo>;
