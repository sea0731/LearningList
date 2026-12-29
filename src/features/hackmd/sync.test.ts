import { beforeEach, describe, expect, it, vi } from "vitest";
import { lessonsRepo } from "@/data/lessons";
import { lessonItemsRepo, type LessonItemsRepo } from "@/data/lessonItems";
import type { HackmdNote } from "@/lib/hackmdCommands";
import { createMemoryDb } from "@/test/memoryDb";
import { resolveConflict, sameText, syncNote, type HackmdApi } from "./sync";

let items: LessonItemsRepo;
let itemId: string;
let remoteText: string;
let hackmd: HackmdApi & { note: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };

const remote = (content: string): HackmdNote => ({
  id: "n1",
  title: "T",
  tags: [],
  lastChangedAt: 99,
  publishLink: null,
  content,
});

beforeEach(async () => {
  const db = createMemoryDb();
  items = lessonItemsRepo(db);
  const lesson = await lessonsRepo(db).create({ title: "L" });
  const item = await items.add({
    lessonId: lesson.id,
    youtubeVideoId: "aaaaaaaaaaa",
    videoTitle: "V",
    metaFetched: true,
    noteMarkdown: "",
  });
  itemId = item.id;
  await items.linkHackmd(itemId, { noteId: "n1", content: "v1", seenAt: "1" });
  remoteText = "v1";
  hackmd = {
    note: vi.fn(async () => remote(remoteText)),
    update: vi.fn(async (_id: string, content: string) => {
      remoteText = content;
    }),
  };
});

describe("syncNote", () => {
  it("does nothing when neither side changed", async () => {
    expect(await syncNote(items, hackmd, itemId)).toEqual({ kind: "synced" });
    expect(hackmd.update).not.toHaveBeenCalled();
  });

  it("sends the app's changes when HackMD didn't change (normal save)", async () => {
    await items.updateNote(itemId, "v2 typed in the app");
    expect(await syncNote(items, hackmd, itemId)).toEqual({ kind: "synced" });
    expect(hackmd.update).toHaveBeenCalledWith("n1", "v2 typed in the app");
    expect(await items.get(itemId)).toMatchObject({
      hackmdDirty: false,
      hackmdBase: "v2 typed in the app",
    });
  });

  it("takes HackMD's text when only HackMD changed", async () => {
    remoteText = "changed on HackMD";
    expect(await syncNote(items, hackmd, itemId)).toEqual({ kind: "tookRemote" });
    expect(await items.get(itemId)).toMatchObject({
      noteMarkdown: "changed on HackMD",
      hackmdBase: "changed on HackMD",
      hackmdSeenAt: "99",
    });
    expect(hackmd.update).not.toHaveBeenCalled();
  });

  it("asks when both changed, and never overwrites HackMD", async () => {
    remoteText = "changed on HackMD";
    await items.updateNote(itemId, "changed in the app");
    expect(await syncNote(items, hackmd, itemId)).toEqual({
      kind: "conflict",
      mine: "changed in the app",
      theirs: "changed on HackMD",
      theirsSeenAt: "99",
    });
    expect(hackmd.update).not.toHaveBeenCalled();
  });

  it("is not a conflict when both made the same change", async () => {
    remoteText = "same\r\n";
    await items.updateNote(itemId, "same");
    expect(await syncNote(items, hackmd, itemId)).toEqual({ kind: "synced" });
    expect((await items.get(itemId))?.hackmdDirty).toBe(false);
  });

  it("keeps the changes when offline or the token was revoked, and sends them later", async () => {
    await items.updateNote(itemId, "written offline");
    const offline = { kind: "offline", message: "no network" };
    hackmd.note.mockRejectedValueOnce(offline);
    expect(await syncNote(items, hackmd, itemId)).toEqual({ kind: "failed", error: offline });
    expect((await items.get(itemId))?.hackmdDirty).toBe(true);

    const revoked = { kind: "invalidToken", message: "Unauthorized" };
    hackmd.update.mockRejectedValueOnce(revoked);
    expect(await syncNote(items, hackmd, itemId)).toEqual({ kind: "failed", error: revoked });
    expect(await items.get(itemId)).toMatchObject({
      noteMarkdown: "written offline",
      hackmdDirty: true,
    });

    expect(await syncNote(items, hackmd, itemId)).toEqual({ kind: "synced" });
    expect(remoteText).toBe("written offline");
  });

  it("leaves local notes alone", async () => {
    await items.unlinkHackmd(itemId, "local");
    expect(await syncNote(items, hackmd, itemId)).toEqual({ kind: "synced" });
    expect(hackmd.note).not.toHaveBeenCalled();
  });
});

describe("resolveConflict", () => {
  const conflict = { mine: "mine", theirs: "theirs", theirsSeenAt: "99" };

  it("Keep mine sends the app's text", async () => {
    await items.updateNote(itemId, "mine");
    await resolveConflict(items, hackmd, itemId, conflict, "mine");
    expect(remoteText).toBe("mine");
    expect(await items.get(itemId)).toMatchObject({ hackmdBase: "mine", hackmdDirty: false });
  });

  it("Take HackMD's replaces the app's text", async () => {
    await items.updateNote(itemId, "mine");
    await resolveConflict(items, hackmd, itemId, conflict, "theirs");
    expect(hackmd.update).not.toHaveBeenCalled();
    expect(await items.get(itemId)).toMatchObject({ noteMarkdown: "theirs", hackmdDirty: false });
  });
});

describe("sameText", () => {
  it("ignores line ends and trailing newlines", () => {
    expect(sameText("a\r\nb\n", "a\nb")).toBe(true);
    expect(sameText("a", "b")).toBe(false);
  });
});
