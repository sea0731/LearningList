import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryDb, MIGRATIONS } from "@/test/memoryDb";
import { createData, type Data } from "./data";
import { localDay } from "./studyLog";

let data: Data;
let lessonId: string;

const add = (id: string) =>
  data.items.add({
    lessonId,
    youtubeVideoId: id.padEnd(11, "x"),
    videoTitle: `Video ${id}`,
    metaFetched: true,
    noteMarkdown: "",
  });

beforeEach(async () => {
  data = createData(createMemoryDb());
  lessonId = (await data.lessons.create({ title: "Rust" })).id;
});

describe("localDay", () => {
  it("is the local date", () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
    expect(localDay(new Date(2026, 11, 31, 0, 1))).toBe("2026-12-31");
  });
});

describe("study log", () => {
  it("adds up what was done with a video on a day", async () => {
    const a = await add("a");
    await data.studyLog.addWatch(a.id, 30, "2026-12-01");
    await data.studyLog.addWatch(a.id, 25.4, "2026-12-01");
    await data.studyLog.addNoteEdit(a.id, "2026-12-01");
    await data.studyLog.addNoteEdit(a.id, "2026-12-01");
    await data.studyLog.addQuestion(a.id, "2026-12-01");
    await data.studyLog.addWatch(a.id, 0, "2026-12-02");

    expect(await data.studyLog.onDay("2026-12-01")).toEqual([
      {
        itemId: a.id,
        lessonId,
        lessonTitle: "Rust",
        videoTitle: "Video a",
        youtubeVideoId: "axxxxxxxxxx",
        watchedSeconds: 55,
        noteEdits: 2,
        questions: 1,
        finished: false,
      },
    ]);
    // Nothing is written for nothing
    expect(await data.studyLog.onDay("2026-12-02")).toEqual([]);
  });

  it("notes the day a video was finished, and forgets it when un-done", async () => {
    const a = await add("a");
    await data.items.setDone(a.id, true, "2026-12-03");
    expect((await data.items.get(a.id))?.doneAt).toBeTruthy();
    expect(await data.studyLog.onDay("2026-12-03")).toMatchObject([{ finished: true }]);

    await data.items.setDone(a.id, false);
    expect((await data.items.get(a.id))?.doneAt).toBeNull();
    // Nothing else was done that day, so the day is empty again
    expect(await data.studyLog.onDay("2026-12-03")).toEqual([]);
    expect(await data.studyLog.totals("2026-12-01", "2026-12-31")).toEqual([]);
    expect(await data.studyLog.studyDays("2026-12-31")).toEqual([]);
  });

  it("lists the days with study, newest first", async () => {
    const a = await add("a");
    await data.studyLog.addWatch(a.id, 60, "2026-12-01");
    await data.studyLog.addNoteEdit(a.id, "2026-12-03");
    await data.studyLog.addQuestion(a.id, "2026-12-03");
    await data.studyLog.addWatch(a.id, 60, "2026-12-09");
    expect(await data.studyLog.studyDays("2026-12-05")).toEqual(["2026-12-03", "2026-12-01"]);
  });

  it("sums days for the calendar", async () => {
    const a = await add("a");
    const b = await add("b");
    await data.studyLog.addWatch(a.id, 600, "2026-12-01");
    await data.studyLog.addWatch(b.id, 300, "2026-12-01");
    await data.items.setDone(b.id, true, "2026-12-01");
    await data.studyLog.addQuestion(a.id, "2026-12-05");
    await data.studyLog.addWatch(a.id, 60, "2026-11-30");

    expect(await data.studyLog.totals("2026-12-01", "2026-12-31")).toEqual([
      {
        day: "2026-12-01",
        watchedSeconds: 900,
        noteEdits: 0,
        questions: 0,
        videosFinished: 1,
        videos: 2,
      },
      {
        day: "2026-12-05",
        watchedSeconds: 0,
        noteEdits: 0,
        questions: 1,
        videosFinished: 0,
        videos: 1,
      },
    ]);
  });

  it("goes away with the video", async () => {
    const a = await add("a");
    await data.studyLog.addWatch(a.id, 60, "2026-12-01");
    await data.items.remove(a.id);
    expect(await data.studyLog.totals("2026-01-01", "2026-12-31")).toEqual([]);
  });
});

describe("migration 0006", () => {
  it("fills in the questions asked before, on their local day", () => {
    const raw = new DatabaseSync(":memory:");
    raw.exec("PRAGMA foreign_keys = ON;");
    for (const sql of MIGRATIONS.slice(0, 5)) raw.exec(sql);
    raw.exec(`
      INSERT INTO lessons (id, title, created_at, updated_at) VALUES ('l', 'L', 'x', 'x');
      INSERT INTO lesson_items (id, lesson_id, position, youtube_video_id, video_title, created_at,
        updated_at) VALUES ('i', 'l', 0, 'v', 'V', 'x', 'x');
      INSERT INTO chat_threads (id, lesson_id, lesson_item_id, created_at, updated_at)
        VALUES ('t', 'l', 'i', 'x', 'x');
      INSERT INTO chat_messages (id, thread_id, role, content, created_at) VALUES
        ('m1', 't', 'user', 'q1', '2026-12-01T10:00:00.000Z'),
        ('m2', 't', 'assistant', 'a1', '2026-12-01T10:00:05.000Z'),
        ('m3', 't', 'user', 'q2', '2026-12-01T11:00:00.000Z');
    `);
    raw.exec(MIGRATIONS[5]);
    const rows = raw.prepare("SELECT day, lesson_item_id, questions FROM study_log").all();
    expect(rows).toEqual([
      { day: localDay(new Date("2026-12-01T10:00:00.000Z")), lesson_item_id: "i", questions: 2 },
    ]);
  });
});
