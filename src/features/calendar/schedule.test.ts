import { beforeEach, describe, expect, it } from "vitest";
import { createData, type Data } from "@/data/data";
import type { LessonItem } from "@/data/lessonItems";
import { createMemoryDb } from "@/test/memoryDb";
import {
  applySchedule,
  nextStudyDay,
  removeSchedule,
  replan,
  scheduleState,
  spread,
  weekdayOf,
} from "./schedule";

const WEEKDAYS = [0, 1, 2, 3, 4];
// 2027-01-04 is a Monday
const MONDAY = "2027-01-04";

describe("spreading a lesson over days", () => {
  it("knows the days of the week", () => {
    expect(weekdayOf(MONDAY)).toBe(0);
    expect(weekdayOf("2027-01-10")).toBe(6);
    expect(nextStudyDay("2027-01-09", WEEKDAYS)).toBe("2027-01-11"); // Saturday → Monday
    expect(nextStudyDay(MONDAY, WEEKDAYS)).toBe(MONDAY);
  });

  it("puts 10 videos, 2 a day on weekdays, on 5 study days", () => {
    const ids = Array.from({ length: 10 }, (_, i) => `v${i}`);
    const days = spread(ids, { startDay: MONDAY, weekdays: WEEKDAYS, perDay: 2 });
    expect(days.map((d) => d.day)).toEqual([
      "2027-01-04",
      "2027-01-05",
      "2027-01-06",
      "2027-01-07",
      "2027-01-08",
    ]);
    expect(days[0].itemIds).toEqual(["v0", "v1"]);
  });

  it("skips the days of the week not picked", () => {
    const days = spread(["a", "b", "c"], { startDay: "2027-01-07", weekdays: [0, 3], perDay: 1 });
    // Thursday, then Monday, then Thursday
    expect(days.map((d) => d.day)).toEqual(["2027-01-07", "2027-01-11", "2027-01-14"]);
  });
});

describe("a lesson's schedule", () => {
  let data: Data;
  let lessonId: string;
  let videos: LessonItem[];

  beforeEach(async () => {
    data = createData(createMemoryDb());
    lessonId = (await data.lessons.create({ title: "Rust" })).id;
    videos = [];
    for (let i = 0; i < 10; i++)
      videos.push(
        await data.items.add({
          lessonId,
          youtubeVideoId: `video${i}`.padEnd(11, "x"),
          videoTitle: `Video ${i}`,
          metaFetched: true,
          noteMarkdown: "",
        }),
      );
  });

  const state = async (today: string) => scheduleState(await data.plans.ofLesson(lessonId), today);

  it("plans the videos not done, and falls behind when a day is skipped", async () => {
    await data.items.setDone(videos[0].id, true, "2027-01-01");
    // A plan made by hand is left alone
    await data.plans.create({ day: MONDAY, lessonId, itemIds: [videos[9].id] });
    const rule = { startDay: MONDAY, weekdays: WEEKDAYS, perDay: 2 };
    expect(await applySchedule(data, lessonId, rule, MONDAY)).toBe(5); // 9 videos left

    expect(await data.schedules.get(lessonId)).toMatchObject(rule);
    expect(await state(MONDAY)).toEqual({ finishDay: "2027-01-08", behind: 0, done: false });

    // Monday's two videos done on Monday; nothing on Tuesday
    await data.items.setDone(videos[1].id, true, MONDAY);
    await data.items.setDone(videos[2].id, true, MONDAY);
    expect(await state("2027-01-06")).toMatchObject({ behind: 1 });

    // Re-plan on Wednesday: done Monday stays, the rest moves on
    expect(await replan(data, lessonId, "2027-01-06")).toBe(4); // 7 left, 2 a day
    expect(await state("2027-01-06")).toEqual({ finishDay: "2027-01-11", behind: 0, done: false });
    const plans = await data.plans.ofLesson(lessonId);
    expect(plans.filter((p) => !p.fromSchedule)).toHaveLength(1);
    expect(plans.filter((p) => p.fromSchedule).map((p) => p.day)).toEqual([
      MONDAY,
      "2027-01-06",
      "2027-01-07",
      "2027-01-08",
      "2027-01-11",
    ]);
  });

  it("stops: plans not done go, done ones stay", async () => {
    await applySchedule(
      data,
      lessonId,
      { startDay: MONDAY, weekdays: WEEKDAYS, perDay: 5 },
      MONDAY,
    );
    for (const v of videos.slice(0, 5)) await data.items.setDone(v.id, true, MONDAY);
    expect(await state("2027-01-05")).toMatchObject({ behind: 0, done: false });

    await removeSchedule(data, lessonId, "2027-01-05");
    expect(await data.schedules.get(lessonId)).toBeNull();
    expect(await state("2027-01-05")).toEqual({ finishDay: MONDAY, behind: 0, done: true });
  });
});
