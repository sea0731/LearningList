import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryDb } from "@/test/memoryDb";
import { lessonsRepo } from "./lessons";
import { lessonItemsRepo, type LessonItemsRepo } from "./lessonItems";
import type { Db } from "./db";

let db: Db;
let items: LessonItemsRepo;
let lessonId: string;

beforeEach(async () => {
  db = createMemoryDb();
  items = lessonItemsRepo(db);
  lessonId = (await lessonsRepo(db).create({ title: "L" })).id;
});

const add = (videoId: string, lesson = lessonId) =>
  items.add({
    lessonId: lesson,
    youtubeVideoId: videoId,
    videoTitle: `Title ${videoId}`,
    metaFetched: false,
    noteMarkdown: `# ${videoId}`,
  });

describe("lessonItemsRepo", () => {
  it("adds videos at the end, each with its note", async () => {
    await add("a");
    await add("b");
    const list = await items.listByLesson(lessonId);
    expect(list.map((i) => [i.youtubeVideoId, i.position, i.noteMarkdown])).toEqual([
      ["a", 0, "# a"],
      ["b", 1, "# b"],
    ]);
    expect(list[0]).toMatchObject({ noteSource: "local", metaFetched: false, channel: "" });
  });

  it("numbers positions per lesson", async () => {
    const other = (await lessonsRepo(db).create({ title: "Other" })).id;
    await add("a");
    const first = await add("x", other);
    expect(first.position).toBe(0);
  });

  it("stores title and channel from YouTube", async () => {
    const item = await add("a");
    await items.updateMeta(item.id, { videoTitle: "Real title", channel: "Some channel" });
    expect(await items.get(item.id)).toMatchObject({
      videoTitle: "Real title",
      channel: "Some channel",
      metaFetched: true,
    });
  });

  it("links the note to HackMD and unlinks it again", async () => {
    const item = await add("a");
    await items.linkHackmd(item.id, { noteId: "n1", content: "# From HackMD", seenAt: "1700" });
    expect(await items.get(item.id)).toMatchObject({
      noteSource: "hackmd",
      hackmdNoteId: "n1",
      hackmdSeenAt: "1700",
      noteMarkdown: "# From HackMD",
    });

    await items.setHackmdSeen(item.id, "1800");
    expect((await items.get(item.id))?.hackmdSeenAt).toBe("1800");

    await items.unlinkHackmd(item.id, "# Latest text");
    expect(await items.get(item.id)).toMatchObject({
      noteSource: "local",
      hackmdNoteId: null,
      hackmdSeenAt: null,
      noteMarkdown: "# Latest text",
    });
  });

  it("saves the note", async () => {
    const item = await add("a");
    await items.updateNote(item.id, "## Summary\nGood video");
    expect((await items.get(item.id))?.noteMarkdown).toBe("## Summary\nGood video");
  });

  it("reorders in one go and leaves other lessons alone", async () => {
    const [a, b, c] = [await add("a"), await add("b"), await add("c")];
    const other = (await lessonsRepo(db).create({ title: "Other" })).id;
    const x = await add("x", other);

    await items.reorder(lessonId, [c.id, a.id, b.id]);

    const list = await items.listByLesson(lessonId);
    expect(list.map((i) => i.youtubeVideoId)).toEqual(["c", "a", "b"]);
    expect(list.map((i) => i.position)).toEqual([0, 1, 2]);
    expect((await items.get(x.id))?.position).toBe(0);

    // ids of another lesson are ignored
    await items.reorder(lessonId, [x.id]);
    expect((await items.get(x.id))?.position).toBe(0);
  });

  it("removing a video removes its note and chats", async () => {
    const item = await add("a");
    await db.execute(
      `INSERT INTO chat_threads (id, lesson_id, lesson_item_id, created_at, updated_at)
       VALUES ('t1', $1, $2, 'now', 'now')`,
      [lessonId, item.id],
    );
    await items.remove(item.id);
    expect(await items.listByLesson(lessonId)).toEqual([]);
    expect(await db.select("SELECT * FROM chat_threads")).toEqual([]);
  });

  it("rejects an item for a lesson that doesn't exist", async () => {
    await expect(add("a", "no-such-lesson")).rejects.toThrow(/FOREIGN KEY/);
  });
});
