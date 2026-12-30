import { beforeEach, describe, expect, it, vi } from "vitest";
import { createData, type Data } from "@/data/data";
import type { LessonItem } from "@/data/lessonItems";
import { localDay } from "@/data/studyLog";
import { createMemoryDb } from "@/test/memoryDb";
import { onDataChange } from "./dataChanged";
import { handleMcpRequest } from "./handleMcpRequest";
import { appendBlock, registerOpenNote } from "./openNotes";

let data: Data;
let lessonId: string;
let video: LessonItem;

const ask = (tool: string, args: Record<string, unknown>) =>
  handleMcpRequest(data, { id: 1, tool, args });

beforeEach(async () => {
  data = createData(createMemoryDb());
  await data.settings.set("studyLogNotesFilled", "yes");
  await data.settings.set("mcpWrites", "on");
  lessonId = (await data.lessons.create({ title: "Rust" })).id;
  video = await data.items.add({
    lessonId,
    youtubeVideoId: "aaaaaaaaaaa",
    videoTitle: "Ownership",
    metaFetched: true,
    noteMarkdown: "# Ownership\n\nMoves.\n\n",
  });
});

describe("adding to a note", () => {
  it("adds at the end, logs the edit and tells open pages", async () => {
    const seen = vi.fn();
    const stop = onDataChange(seen);
    const answer = await ask("append_to_note", {
      video_id: video.id,
      text: "## Quiz\n- What moves?",
    });
    stop();

    expect(answer).toMatchObject({ ok: true, message: expect.stringContaining("2 lines") });
    expect(answer.notice).toContain("Ownership");
    expect((await data.items.get(video.id))?.noteMarkdown).toBe(
      "# Ownership\n\nMoves.\n\n## Quiz\n- What moves?\n",
    );
    await vi.waitFor(async () =>
      expect(await data.studyLog.onDay(localDay())).toMatchObject([{ noteEdits: 1 }]),
    );
    expect(seen).toHaveBeenCalledWith({ lessonId, itemId: video.id });
  });

  it("goes through the editor when the note is open", async () => {
    const editor = vi.fn();
    const close = registerOpenNote(video.id, editor);
    await ask("append_to_note", { video_id: video.id, text: "Added" });
    close();
    expect(editor).toHaveBeenCalledWith("Added");
    // The editor saves it; nothing written behind its back
    expect((await data.items.get(video.id))?.noteMarkdown).toBe("# Ownership\n\nMoves.\n\n");
  });

  it("marks a HackMD note as not sent yet", async () => {
    await data.items.linkHackmd(video.id, { noteId: "h1", content: "Remote", seenAt: null });
    const answer = await ask("append_to_note", { video_id: video.id, text: "More" });
    expect(answer.message).toContain("HackMD");
    expect(await data.items.get(video.id)).toMatchObject({
      noteMarkdown: "Remote\n\nMore\n",
      hackmdDirty: true,
    });
  });

  it("puts one empty line before the added text", () => {
    expect(appendBlock("Text\n\n\n", "  More  ")).toBe("Text\n\nMore\n");
    expect(appendBlock("", "More")).toBe("More\n");
  });
});

describe("other changes", () => {
  it("marks done and not done, in the study log too", async () => {
    expect(await ask("mark_done", { video_id: video.id })).toMatchObject({ ok: true });
    expect((await data.items.get(video.id))?.done).toBe(true);
    expect(await data.studyLog.onDay(localDay())).toMatchObject([{ finished: true }]);

    expect(await ask("mark_done", { video_id: video.id, done: false })).toMatchObject({
      ok: true,
      message: "Marked “Ownership” as not done.",
    });
    expect((await data.items.get(video.id))?.done).toBe(false);
  });

  it("adds a video with its title from YouTube", async () => {
    const answer = await ask("add_video", {
      lesson_id: lessonId,
      youtube_url: "https://youtu.be/bbbbbbbbbbb",
    });
    expect(answer).toMatchObject({ ok: true });
    const list = await data.items.listByLesson(lessonId);
    expect(list.map((v) => v.videoTitle)).toEqual(["Ownership", "Video bbbbbbbbbbb"]);
    expect(answer.message).toContain(list[1].id);

    // The app's own rules: no doubles, only YouTube links
    expect(
      await ask("add_video", { lesson_id: lessonId, youtube_url: "https://youtu.be/bbbbbbbbbbb" }),
    ).toMatchObject({ ok: false, message: "This video is already in the lesson" });
    expect(
      await ask("add_video", { lesson_id: lessonId, youtube_url: "https://example.com" }),
    ).toMatchObject({ ok: false });
  });

  it("says what is wrong", async () => {
    expect(await ask("mark_done", { video_id: "nope" })).toMatchObject({
      ok: false,
      message: "No video with id nope.",
    });
    expect(await ask("add_video", { lesson_id: "nope", youtube_url: "x" })).toMatchObject({
      ok: false,
      message: "No lesson with id nope.",
    });
    expect(await ask("append_to_note", { video_id: video.id })).toMatchObject({ ok: false });
    expect(await ask("delete_lesson", {})).toMatchObject({ ok: false });
  });

  it("does nothing while changes are turned off", async () => {
    await data.settings.set("mcpWrites", "off");
    const answer = await ask("mark_done", { video_id: video.id });
    expect(answer).toMatchObject({ ok: false, message: expect.stringContaining("turned off") });
    expect((await data.items.get(video.id))?.done).toBe(false);
  });
});
