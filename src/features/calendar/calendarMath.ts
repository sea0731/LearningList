import type { DayTotal } from "@/data/studyLog";
import { localDay } from "@/data/studyLog";

/** A month: `month` is 0–11 like `Date`. */
export interface Month {
  year: number;
  month: number;
}

export interface GridDay {
  /** YYYY-MM-DD */
  day: string;
  /** Part of the month shown (the other days fill the first and last week). */
  inMonth: boolean;
}

/** The date of a YYYY-MM-DD day, at local midnight. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(day: string, n: number): string {
  const date = parseDay(day);
  date.setDate(date.getDate() + n);
  return localDay(date);
}

export function monthOf(day: string): Month {
  const date = parseDay(day);
  return { year: date.getFullYear(), month: date.getMonth() };
}

export function addMonths({ year, month }: Month, n: number): Month {
  const date = new Date(year, month + n, 1);
  return { year: date.getFullYear(), month: date.getMonth() };
}

/** The Monday of the week `day` is in (weeks start on Monday). */
export function weekStart(day: string): string {
  const weekday = (parseDay(day).getDay() + 6) % 7; // Monday = 0
  return addDays(day, -weekday);
}

/** First and last day of the month. */
export function monthRange({ year, month }: Month): { from: string; to: string } {
  return {
    from: localDay(new Date(year, month, 1)),
    to: localDay(new Date(year, month + 1, 0)),
  };
}

/** The weeks shown for a month: Monday to Sunday, from the week of the 1st to the week of the last. */
export function monthGrid(m: Month): GridDay[][] {
  const { from, to } = monthRange(m);
  const weeks: GridDay[][] = [];
  let day = weekStart(from);
  while (day <= to) {
    const week: GridDay[] = [];
    for (let i = 0; i < 7; i++) {
      week.push({ day, inMonth: day >= from && day <= to });
      day = addDays(day, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/** Minutes of study that make a day "more" and "a lot". */
export const MORE_MINUTES = 15;
export const A_LOT_MINUTES = 45;

/** How much was studied on a day: 0 none, 1 a little, 2 more, 3 a lot. */
export function studyLevel(total: DayTotal | undefined): 0 | 1 | 2 | 3 {
  if (!total) return 0;
  const minutes = total.watchedSeconds / 60;
  if (minutes >= A_LOT_MINUTES) return 3;
  if (minutes >= MORE_MINUTES) return 2;
  const didSomething =
    total.watchedSeconds > 0 ||
    total.noteEdits > 0 ||
    total.questions > 0 ||
    total.videosFinished > 0;
  return didSomething ? 1 : 0;
}

/**
 * Days in a row with study, up to today. A day without study yet today doesn't break the
 * streak: it then counts up to yesterday. `days` are the study days, newest first.
 */
export function streak(days: string[], today: string): number {
  const studied = new Set(days);
  let day = studied.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (studied.has(day)) {
    count++;
    day = addDays(day, -1);
  }
  return count;
}

/** "1 h 5 min", "25 min", "under a minute" or "" for nothing. */
export function formatStudyTime(seconds: number): string {
  if (seconds <= 0) return "";
  const minutes = Math.round(seconds / 60);
  if (minutes === 0) return "under a minute";
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${minutes / 60} h`;
}

/** Sums days (e.g. a week or a month). */
export function sumTotals(totals: DayTotal[]): { watchedSeconds: number; videosFinished: number } {
  return totals.reduce(
    (sum, t) => ({
      watchedSeconds: sum.watchedSeconds + t.watchedSeconds,
      videosFinished: sum.videosFinished + t.videosFinished,
    }),
    { watchedSeconds: 0, videosFinished: 0 },
  );
}

/** "Fri, Jan 8" */
export const shortDate = (day: string) =>
  parseDay(day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
