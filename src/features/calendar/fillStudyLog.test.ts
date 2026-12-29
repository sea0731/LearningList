import { describe, expect, it } from "vitest";
import { createData } from "@/data/data";
import { localDay } from "@/data/studyLog";
import { noteTemplate } from "@/features/lessons/videos";
import { createMemoryDb } from "@/test/memoryDb";
import { fillStudyLogFromNotes } from "./fillStudyLog";

describe("fillStudyLogFromNotes", () => {
  it("counts written notes once, on the day of their last change", async () => {
    const data = createData(createMemoryDb());
    const lessonId = (await data.lessons.create({ title: "Rust" })).id;
    const add = (id: string, note: string) =>
      data.items.add({
        lessonId,
        youtubeVideoId: id,
        videoTitle: id,
        metaFetched: true,
        noteMarkdown: note,
      });
    const written = await add("aaaaaaaaaaa", "my own words");
    await add("bbbbbbbbbbb", noteTemplate("bbbbbbbbbbb", "bbbbbbbbbbb"));
    await add("ccccccccccc", "  ");
    const day = localDay(new Date(written.updatedAt));

    expect(await fillStudyLogFromNotes(data)).toBe(1);
    expect(await data.studyLog.onDay(day)).toMatchObject([{ itemId: written.id, noteEdits: 1 }]);
    // Only once
    expect(await fillStudyLogFromNotes(data)).toBe(0);
    expect(await data.studyLog.onDay(day)).toMatchObject([{ noteEdits: 1 }]);
  });
});
