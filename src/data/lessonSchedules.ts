import { now, type Db } from "./db";

/** How a whole lesson is planned. */
export interface ScheduleRule {
  /** First day, YYYY-MM-DD */
  startDay: string;
  /** Days of the week to study, 0 = Monday … 6 = Sunday */
  weekdays: number[];
  /** Videos per study day */
  perDay: number;
}

export interface LessonSchedule extends ScheduleRule {
  lessonId: string;
}

interface Row {
  lesson_id: string;
  start_day: string;
  weekdays: string;
  per_day: number;
}

const toSchedule = (r: Row): LessonSchedule => ({
  lessonId: r.lesson_id,
  startDay: r.start_day,
  weekdays: r.weekdays.split(",").filter(Boolean).map(Number),
  perDay: Number(r.per_day),
});

export function lessonSchedulesRepo(db: Db) {
  return {
    async get(lessonId: string): Promise<LessonSchedule | null> {
      const rows = await db.select<Row>("SELECT * FROM lesson_schedules WHERE lesson_id = $1", [
        lessonId,
      ]);
      return rows[0] ? toSchedule(rows[0]) : null;
    },

    async list(): Promise<LessonSchedule[]> {
      return (await db.select<Row>("SELECT * FROM lesson_schedules")).map(toSchedule);
    },

    /** Saves the lesson's schedule (replacing the old one). */
    async save(lessonId: string, rule: ScheduleRule): Promise<void> {
      const weekdays = [...new Set(rule.weekdays)].filter((d) => d >= 0 && d <= 6).sort();
      if (weekdays.length === 0) throw new Error("Pick at least one day of the week");
      if (!(rule.perDay >= 1)) throw new Error("At least one video a day");
      const at = now();
      await db.execute(
        `INSERT INTO lesson_schedules (lesson_id, start_day, weekdays, per_day, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $5)
         ON CONFLICT (lesson_id) DO UPDATE SET start_day = excluded.start_day,
           weekdays = excluded.weekdays, per_day = excluded.per_day, updated_at = excluded.updated_at`,
        [lessonId, rule.startDay, weekdays.join(","), Math.round(rule.perDay), at],
      );
    },

    async remove(lessonId: string): Promise<void> {
      await db.execute("DELETE FROM lesson_schedules WHERE lesson_id = $1", [lessonId]);
    },
  };
}
