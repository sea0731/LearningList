import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryDb } from "@/test/memoryDb";
import { lessonsRepo, type LessonsRepo } from "./lessons";
import { lessonItemsRepo } from "./lessonItems";
import type { Db } from "./db";

let db: Db;
let lessons: LessonsRepo;

beforeEach(() => {
  db = createMemoryDb();
  lessons = lessonsRepo(db);
});

describe("lessonsRepo", () => {
  it("creates a lesson with a trimmed title and no videos", async () => {
    const lesson = await lessons.create({ title: "  Rust basics ", description: " ch. 1-3 " });
    expect(lesson).toMatchObject({
      title: "Rust basics",
      description: "ch. 1-3",
      videoCount: 0,
      lastOpenedAt: null,
    });
    expect(lesson.createdAt).toBe(lesson.updatedAt);
  });

  it("refuses an empty title", async () => {
    await expect(lessons.create({ title: "   " })).rejects.toThrow("needs a title");
  });

  it("lists the most recently opened lesson first", async () => {
    const a = await lessons.create({ title: "A" });
    await new Promise((r) => setTimeout(r, 5));
    await lessons.create({ title: "B" });
    expect((await lessons.list()).map((l) => l.title)).toEqual(["B", "A"]);

    await new Promise((r) => setTimeout(r, 5));
    await lessons.markOpened(a.id);
    expect((await lessons.list()).map((l) => l.title)).toEqual(["A", "B"]);
  });

  it("renames and changes the description", async () => {
    const lesson = await lessons.create({ title: "Old" });
    await lessons.update(lesson.id, { title: "New" });
    expect((await lessons.get(lesson.id))?.title).toBe("New");

    await lessons.update(lesson.id, { description: "about it" });
    expect(await lessons.get(lesson.id)).toMatchObject({ title: "New", description: "about it" });

    await expect(lessons.update(lesson.id, { title: "" })).rejects.toThrow();
  });

  it("counts videos", async () => {
    const lesson = await lessons.create({ title: "L" });
    const items = lessonItemsRepo(db);
    for (const v of ["a", "b"]) {
      await items.add({
        lessonId: lesson.id,
        youtubeVideoId: v,
        videoTitle: v,
        metaFetched: false,
        noteMarkdown: "",
      });
    }
    expect(await lessons.get(lesson.id)).toMatchObject({ videoCount: 2, doneCount: 0 });

    const [first] = await items.listByLesson(lesson.id);
    await items.setDone(first.id, true);
    expect(await lessons.get(lesson.id)).toMatchObject({ videoCount: 2, doneCount: 1 });
  });

  it("deleting a lesson deletes its videos and chats", async () => {
    const lesson = await lessons.create({ title: "L" });
    const item = await lessonItemsRepo(db).add({
      lessonId: lesson.id,
      youtubeVideoId: "x",
      videoTitle: "x",
      metaFetched: false,
      noteMarkdown: "note",
    });
    await db.execute(
      `INSERT INTO chat_threads (id, lesson_id, lesson_item_id, created_at, updated_at)
       VALUES ('t1', $1, $2, 'now', 'now')`,
      [lesson.id, item.id],
    );

    await lessons.remove(lesson.id);

    expect(await lessons.get(lesson.id)).toBeNull();
    expect(await db.select("SELECT * FROM lesson_items")).toEqual([]);
    expect(await db.select("SELECT * FROM chat_threads")).toEqual([]);
  });
});
