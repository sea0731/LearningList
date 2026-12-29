import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/test/memoryDb";
import { chatsRepo, chatTitle } from "./chats";
import { lessonsRepo } from "./lessons";
import { lessonItemsRepo } from "./lessonItems";

async function setup() {
  const db = createMemoryDb();
  const lesson = await lessonsRepo(db).create({ title: "L", description: "" });
  const add = (id: string) =>
    lessonItemsRepo(db).add({
      lessonId: lesson.id,
      youtubeVideoId: id,
      videoTitle: id,
      metaFetched: true,
      noteMarkdown: "",
    });
  return { db, lesson, a: await add("aaaaaaaaaaa"), b: await add("bbbbbbbbbbb") };
}

describe("chatsRepo", () => {
  it("saves chats per video with their messages in order", async () => {
    const { db, lesson, a, b } = await setup();
    const chats = chatsRepo(db);
    const first = await chats.create({ lessonId: lesson.id, itemId: a.id, title: "First?" });
    await chats.addMessage(first.id, "user", "First?");
    await chats.addMessage(first.id, "assistant", "Answer 1");
    await chats.addMessage(first.id, "user", "More?");
    await chats.create({ lessonId: lesson.id, itemId: b.id, title: "Other video" });

    expect((await chats.messages(first.id)).map((m) => [m.role, m.content])).toEqual([
      ["user", "First?"],
      ["assistant", "Answer 1"],
      ["user", "More?"],
    ]);
    expect((await chats.listByItem(a.id)).map((t) => t.title)).toEqual(["First?"]);
  });

  it("lists the most recently used chat first", async () => {
    const { db, lesson, a } = await setup();
    const chats = chatsRepo(db);
    const older = await chats.create({ lessonId: lesson.id, itemId: a.id, title: "Older" });
    await chats.create({ lessonId: lesson.id, itemId: a.id, title: "Newer" });
    await new Promise((r) => setTimeout(r, 5));
    await chats.addMessage(older.id, "user", "again");

    expect((await chats.listByItem(a.id)).map((t) => t.title)).toEqual(["Older", "Newer"]);
  });

  it("deletes a chat with its messages, and chats go with their video", async () => {
    const { db, lesson, a } = await setup();
    const chats = chatsRepo(db);
    const one = await chats.create({ lessonId: lesson.id, itemId: a.id, title: "One" });
    await chats.addMessage(one.id, "user", "x");
    await chats.remove(one.id);
    expect(await chats.listByItem(a.id)).toEqual([]);
    expect(await chats.messages(one.id)).toEqual([]);

    const two = await chats.create({ lessonId: lesson.id, itemId: a.id, title: "Two" });
    await lessonItemsRepo(db).remove(a.id);
    expect(await chats.listByItem(a.id)).toEqual([]);
    expect(await chats.messages(two.id)).toEqual([]);
  });
});

describe("chatTitle", () => {
  it("is the question on one short line", () => {
    expect(chatTitle("  What is\n ownership? ")).toBe("What is ownership?");
    expect(chatTitle("x".repeat(100))).toHaveLength(60);
  });
});
