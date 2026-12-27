import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Data } from "@/app/DataProvider";
import { lessonsRepo } from "@/data/lessons";
import { lessonItemsRepo } from "@/data/lessonItems";
import { settingsRepo } from "@/data/settings";
import { fetchVideoMeta } from "@/lib/youtube/meta";
import { createMemoryDb } from "@/test/memoryDb";
import { addVideo, moveId, noteTemplate, refreshMissingTitles } from "./videos";

const ID = "dQw4w9WgXcQ";
let data: Data;
let lessonId: string;

beforeEach(async () => {
  const db = createMemoryDb();
  data = { db, lessons: lessonsRepo(db), items: lessonItemsRepo(db), settings: settingsRepo(db) };
  lessonId = (await data.lessons.create({ title: "L" })).id;
});

describe("noteTemplate", () => {
  it("has the title, the link and the sections", () => {
    const note = noteTemplate("Intro to Rust", ID);
    expect(note).toBe(
      `# Intro to Rust\n> Source: https://www.youtube.com/watch?v=${ID}\n\n` +
        "## Summary\n\n## Key points\n- [00:00] \n\n## Questions\n\n## Takeaways\n",
    );
  });
});

describe("addVideo", () => {
  it("adds the video with title, channel and a note from the template", async () => {
    vi.mocked(fetchVideoMeta).mockResolvedValueOnce({
      ok: true,
      meta: { title: "Never Gonna Give You Up", channel: "Rick Astley" },
    });

    const result = await addVideo(data, lessonId, `https://youtu.be/${ID}?t=5`);

    expect(result).toMatchObject({ ok: true, titleMissing: false });
    const [item] = await data.items.listByLesson(lessonId);
    expect(item).toMatchObject({
      youtubeVideoId: ID,
      videoTitle: "Never Gonna Give You Up",
      channel: "Rick Astley",
      metaFetched: true,
      noteMarkdown: noteTemplate("Never Gonna Give You Up", ID),
    });
  });

  it("refuses something that isn't a video link", async () => {
    expect(await addVideo(data, lessonId, "hello")).toEqual({
      ok: false,
      error: "That's not a YouTube video link",
    });
    expect(fetchVideoMeta).not.toHaveBeenCalled();
  });

  it("refuses a video that is already in the lesson", async () => {
    await addVideo(data, lessonId, `https://youtu.be/${ID}`);
    const again = await addVideo(data, lessonId, `https://www.youtube.com/watch?v=${ID}`);
    expect(again).toEqual({ ok: false, error: "This video is already in the lesson" });
  });

  it.each([
    [{ kind: "notFound" }, /doesn't know this video/],
    [{ kind: "notEmbeddable" }, /doesn't allow playing this video outside YouTube/],
  ] as const)("refuses when YouTube says %j", async (error, message) => {
    vi.mocked(fetchVideoMeta).mockResolvedValueOnce({ ok: false, error });
    const result = await addVideo(data, lessonId, `https://youtu.be/${ID}`);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(message);
    expect(await data.items.listByLesson(lessonId)).toEqual([]);
  });

  it("adds the video when offline and fetches the title later", async () => {
    vi.mocked(fetchVideoMeta).mockResolvedValueOnce({
      ok: false,
      error: { kind: "offline", message: "no connection" },
    });
    const result = await addVideo(data, lessonId, `https://youtu.be/${ID}`);
    expect(result).toMatchObject({ ok: true, titleMissing: true });

    let [item] = await data.items.listByLesson(lessonId);
    expect(item).toMatchObject({ videoTitle: ID, metaFetched: false });

    // Back online
    vi.mocked(fetchVideoMeta).mockResolvedValueOnce({
      ok: true,
      meta: { title: "Real title", channel: "Channel" },
    });
    expect(await refreshMissingTitles(data, [item])).toBe(1);

    [item] = await data.items.listByLesson(lessonId);
    expect(item).toMatchObject({ videoTitle: "Real title", channel: "Channel", metaFetched: true });
    expect(item.noteMarkdown).toBe(noteTemplate("Real title", ID)); // untouched note follows
  });

  it("doesn't overwrite a note the user already wrote in", async () => {
    vi.mocked(fetchVideoMeta).mockResolvedValueOnce({
      ok: false,
      error: { kind: "offline", message: "" },
    });
    await addVideo(data, lessonId, `https://youtu.be/${ID}`);
    let [item] = await data.items.listByLesson(lessonId);
    await data.items.updateNote(item.id, "My own notes");
    [item] = await data.items.listByLesson(lessonId);

    await refreshMissingTitles(data, [item]);

    [item] = await data.items.listByLesson(lessonId);
    expect(item.videoTitle).toBe(`Video ${ID}`);
    expect(item.noteMarkdown).toBe("My own notes");
  });
});

describe("moveId", () => {
  it("moves an id up or down", () => {
    expect(moveId(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveId(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
  });
});
