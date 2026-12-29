import { describe, expect, it } from "vitest";
import type { DayTotal } from "@/data/studyLog";
import {
  addDays,
  addMonths,
  formatStudyTime,
  monthGrid,
  monthRange,
  streak,
  studyLevel,
  sumTotals,
  weekStart,
} from "./calendarMath";

const total = (over: Partial<DayTotal>): DayTotal => ({
  day: "2026-12-01",
  watchedSeconds: 0,
  noteEdits: 0,
  questions: 0,
  videosFinished: 0,
  videos: 1,
  ...over,
});

describe("calendar math", () => {
  it("moves days and months across their ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(addMonths({ year: 2026, month: 11 }, 1)).toEqual({ year: 2027, month: 0 });
    expect(addMonths({ year: 2026, month: 0 }, -1)).toEqual({ year: 2025, month: 11 });
    expect(monthRange({ year: 2028, month: 1 })).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });

  it("starts weeks on Monday", () => {
    expect(weekStart("2026-12-30")).toBe("2026-12-28"); // a Wednesday
    expect(weekStart("2026-12-28")).toBe("2026-12-28");
    expect(weekStart("2027-01-03")).toBe("2026-12-28"); // a Sunday
  });

  it("lays out a month in whole weeks", () => {
    const weeks = monthGrid({ year: 2026, month: 11 }); // December 2026: Tue 1st to Thu 31st
    expect(weeks).toHaveLength(5);
    expect(weeks[0][0]).toEqual({ day: "2026-11-30", inMonth: false });
    expect(weeks[0][1]).toEqual({ day: "2026-12-01", inMonth: true });
    expect(weeks[4][6]).toEqual({ day: "2027-01-03", inMonth: false });
    expect(weeks.flat().filter((d) => d.inMonth)).toHaveLength(31);
  });

  it("colors a day by study time", () => {
    expect(studyLevel(undefined)).toBe(0);
    expect(studyLevel(total({ questions: 1 }))).toBe(1);
    expect(studyLevel(total({ watchedSeconds: 14 * 60 }))).toBe(1);
    expect(studyLevel(total({ watchedSeconds: 15 * 60 }))).toBe(2);
    expect(studyLevel(total({ watchedSeconds: 45 * 60 }))).toBe(3);
  });

  it("counts the streak up to today, or yesterday when today has nothing yet", () => {
    const days = ["2026-12-30", "2026-12-29", "2026-12-28", "2026-12-25"];
    expect(streak(days, "2026-12-30")).toBe(3);
    expect(streak(days.slice(1), "2026-12-30")).toBe(2);
    expect(streak(days.slice(2), "2026-12-30")).toBe(0);
    expect(streak([], "2026-12-30")).toBe(0);
  });

  it("writes study time", () => {
    expect(formatStudyTime(0)).toBe("");
    expect(formatStudyTime(20)).toBe("under a minute");
    expect(formatStudyTime(25 * 60)).toBe("25 min");
    expect(formatStudyTime(65 * 60)).toBe("1 h 5 min");
    expect(formatStudyTime(120 * 60)).toBe("2 h");
  });

  it("sums days", () => {
    expect(
      sumTotals([total({ watchedSeconds: 60, videosFinished: 1 }), total({ watchedSeconds: 30 })]),
    ).toEqual({ watchedSeconds: 90, videosFinished: 1 });
  });
});
