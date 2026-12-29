import type { Data } from "@/data/data";
import type { ScheduleRule } from "@/data/lessonSchedules";
import { planStatus, type StudyPlan } from "@/data/studyPlans";
import { addDays, parseDay } from "./calendarMath";

/** Day of the week of a YYYY-MM-DD day, 0 = Monday … 6 = Sunday. */
export const weekdayOf = (day: string) => (parseDay(day).getDay() + 6) % 7;

/** The first study day on or after `from`. */
export function nextStudyDay(from: string, weekdays: number[]): string {
  if (weekdays.length === 0) throw new Error("Pick at least one day of the week");
  let day = from;
  while (!weekdays.includes(weekdayOf(day))) day = addDays(day, 1);
  return day;
}

/** Spreads videos over the study days from the rule's start: `perDay` a day, in order. */
export function spread(
  itemIds: string[],
  rule: ScheduleRule,
): { day: string; itemIds: string[] }[] {
  const days: { day: string; itemIds: string[] }[] = [];
  let day = rule.startDay;
  for (let i = 0; i < itemIds.length; i += rule.perDay) {
    day = nextStudyDay(day, rule.weekdays);
    days.push({ day, itemIds: itemIds.slice(i, i + rule.perDay) });
    day = addDays(day, 1);
  }
  return days;
}

export interface ScheduleState {
  /** Day of the last planned videos */
  finishDay: string;
  /** Plans whose day has passed with videos not done */
  behind: number;
  /** Every planned video is done */
  done: boolean;
}

/** Where a lesson stands with its schedule; null without schedule plans. */
export function scheduleState(plans: StudyPlan[], today: string): ScheduleState | null {
  const own = plans.filter((p) => p.fromSchedule);
  if (own.length === 0) return null;
  const states = own.map((p) => planStatus(p, today));
  return {
    finishDay: own.reduce((last, p) => (p.day > last ? p.day : last), own[0].day),
    behind: states.filter((s) => s === "missed").length,
    done: states.every((s) => s === "done"),
  };
}

/** The videos still to plan: not done, in the lesson's order. */
export async function videosLeft(data: Data, lessonId: string): Promise<string[]> {
  return (await data.items.listByLesson(lessonId)).filter((v) => !v.done).map((v) => v.id);
}

/**
 * Plans the lesson by `rule`: the schedule's plans not done yet are replaced by new ones for
 * the videos not done. Returns how many days were planned.
 */
export async function applySchedule(
  data: Data,
  lessonId: string,
  rule: ScheduleRule,
  today: string,
): Promise<number> {
  await data.schedules.save(lessonId, rule);
  await dropOpenPlans(data, lessonId, today);
  const days = spread(await videosLeft(data, lessonId), rule);
  for (const { day, itemIds } of days)
    await data.plans.create({ day, lessonId, itemIds, fromSchedule: true });
  return days.length;
}

/** Behind schedule: plans what's left again, from the next study day on (today if it is one). */
export async function replan(data: Data, lessonId: string, today: string): Promise<number> {
  const schedule = await data.schedules.get(lessonId);
  if (!schedule) throw new Error("This lesson has no schedule");
  return applySchedule(data, lessonId, { ...schedule, startDay: today }, today);
}

/** Stops the schedule: its plans not done yet go away, done ones stay in the calendar. */
export async function removeSchedule(data: Data, lessonId: string, today: string) {
  await dropOpenPlans(data, lessonId, today);
  await data.schedules.remove(lessonId);
}

async function dropOpenPlans(data: Data, lessonId: string, today: string) {
  const open = (await data.plans.ofLesson(lessonId)).filter(
    (p) => p.fromSchedule && planStatus(p, today) !== "done",
  );
  await data.plans.removeMany(open.map((p) => p.id));
}
