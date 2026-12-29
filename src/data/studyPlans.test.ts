import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryDb } from "@/test/memoryDb";
import { createData, type Data } from "./data";
import type { LessonItem } from "./lessonItems";
import { planStatus, type StudyPlan } from "./studyPlans";

let data: Data;
let lessonId: string;
let videos: LessonItem[];

beforeEach(async () => {
  data = createData(createMemoryDb());
  lessonId = (await data.lessons.create({ title: "Rust" })).id;
  videos = [];
  for (const id of ["a", "b", "c"])
    videos.push(
      await data.items.add({
        lessonId,
        youtubeVideoId: id.padEnd(11, "x"),
        videoTitle: `Video ${id}`,
        metaFetched: true,
        noteMarkdown: "",
      }),
    );
});

describe("study plans", () => {
  it("keeps a day's videos in the order they were picked", async () => {
    const plan = await data.plans.create({
      day: "2026-12-31",
      lessonId,
      itemIds: [videos[2].id, videos[0].id],
      note: "  before the holiday ",
      minutes: 30,
    });
    expect(plan).toMatchObject({
      day: "2026-12-31",
      lessonTitle: "Rust",
      note: "before the holiday",
      minutes: 30,
    });
    expect(plan.videos.map((v) => v.videoTitle)).toEqual(["Video c", "Video a"]);
    expect(await data.plans.between("2026-12-01", "2026-12-31")).toHaveLength(1);
    expect(await data.plans.between("2027-01-01", "2027-01-31")).toEqual([]);
    expect(await data.plans.ofLesson(lessonId)).toHaveLength(1);
  });

  it("takes only videos of the lesson, and at least one", async () => {
    const other = (await data.lessons.create({ title: "Go" })).id;
    const plan = await data.plans.create({
      day: "2026-12-31",
      lessonId: other,
      itemIds: [videos[0].id],
    });
    expect(plan.videos).toEqual([]);
    await expect(data.plans.create({ day: "2026-12-31", lessonId, itemIds: [] })).rejects.toThrow(
      "Pick at least one video",
    );
    await expect(
      data.plans.create({ day: "31.12.2026", lessonId, itemIds: [videos[0].id] }),
    ).rejects.toThrow("Not a day");
  });

  it("moves, and goes away with the plan, the lesson or the video", async () => {
    const plan = await data.plans.create({
      day: "2026-12-01",
      lessonId,
      itemIds: [videos[0].id, videos[1].id],
    });
    await data.plans.moveTo(plan.id, "2026-12-30");
    expect((await data.plans.get(plan.id))?.day).toBe("2026-12-30");

    await data.items.remove(videos[0].id);
    expect((await data.plans.get(plan.id))?.videos).toHaveLength(1);

    await data.plans.remove(plan.id);
    expect(await data.plans.get(plan.id)).toBeNull();

    await data.plans.create({ day: "2026-12-01", lessonId, itemIds: [videos[1].id] });
    await data.lessons.remove(lessonId);
    expect(await data.plans.between("2026-01-01", "2026-12-31")).toEqual([]);
  });

  it("is done when its videos are done by its day", async () => {
    const plan = await data.plans.create({
      day: "2026-12-30",
      lessonId,
      itemIds: [videos[0].id, videos[1].id],
    });
    const status = async (today: string) =>
      planStatus((await data.plans.get(plan.id)) as StudyPlan, today);

    expect(await status("2026-12-30")).toBe("planned");
    expect(await status("2026-12-31")).toBe("missed");

    await data.items.setDone(videos[0].id, true, "2026-12-29");
    expect(await status("2026-12-30")).toBe("planned");
    await data.items.setDone(videos[1].id, true, "2026-12-30");
    // done_at is now; for the test only its local day matters
    const loaded = (await data.plans.get(plan.id)) as StudyPlan;
    expect(loaded.videos.every((v) => v.done)).toBe(true);
    const late = { ...loaded, day: "2020-01-01" };
    expect(planStatus(late, "2026-12-30")).toBe("missed");
    const onTime = { ...loaded, day: "2099-01-01" };
    expect(planStatus(onTime, "2026-12-30")).toBe("done");
    // Done before the study log (no date): counts
    const earlier = {
      ...late,
      videos: late.videos.map((v) => ({ ...v, doneAt: null })),
    };
    expect(planStatus(earlier, "2026-12-30")).toBe("done");
  });
});
