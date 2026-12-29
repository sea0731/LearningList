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

    expect((await items.get(item.id))?.hackmdBase).toBe("# From HackMD");

    await items.unlinkHackmd(item.id, "# Latest text");
    expect(await items.get(item.id)).toMatchObject({
      noteSource: "local",
      hackmdNoteId: null,
      hackmdSeenAt: null,
      noteMarkdown: "# Latest text",
    });
  });

  it("tracks changes a linked note has to send to HackMD", async () => {
    const item = await add("a");
    await items.updateNote(item.id, "local edit");
    expect((await items.get(item.id))?.hackmdDirty).toBe(false); // not linked

    await items.linkHackmd(item.id, { noteId: "n1", content: "base", seenAt: "1" });
    await items.updateNote(item.id, "changed");
    expect((await items.get(item.id))?.hackmdDirty).toBe(true);
    await items.updateNote(item.id, "base"); // typed back to HackMD's text
    expect((await items.get(item.id))?.hackmdDirty).toBe(false);

    await items.updateNote(item.id, "sent");
    await items.markSynced(item.id, "sent", "2");
    expect(await items.get(item.id)).toMatchObject({ hackmdDirty: false, hackmdBase: "sent" });

    // Typed again while the save to HackMD was on its way: still to be sent
    await items.updateNote(item.id, "newer");
    await items.markSynced(item.id, "sent", "3");
    expect((await items.get(item.id))?.hackmdDirty).toBe(true);

    await items.takeRemote(item.id, "from HackMD", "4");
    expect(await items.get(item.id)).toMatchObject({
      noteMarkdown: "from HackMD",
      hackmdBase: "from HackMD",
      hackmdDirty: false,
      hackmdSeenAt: "4",
    });
  });

  it("remembers where the video was left and whether it is done", async () => {
    const item = await add("a");
    expect(item).toMatchObject({ lastPosition: 0, done: false });

    await items.savePosition(item.id, 83.456);
    await items.setDone(item.id, true);
    expect(await items.get(item.id)).toMatchObject({
      lastPosition: 83.5,
      done: true,
      updatedAt: item.updatedAt,
    });

    await items.savePosition(item.id, Number.NaN);
    await items.setDone(item.id, false);
    expect(await items.get(item.id)).toMatchObject({ lastPosition: 0, done: false });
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
