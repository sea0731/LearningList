import { beforeEach, describe, expect, it } from "vitest";
import type { Data } from "@/app/DataProvider";
import { createData } from "@/data/data";
import type { Playlist } from "@/lib/youtubeAccount";
import { createMemoryDb } from "@/test/memoryDb";
import { importPlaylist } from "./importPlaylist";
import { noteTemplate } from "./videos";

let data: Data;

beforeEach(() => {
  data = createData(createMemoryDb());
});

const video = (n: number) => ({
  videoId: `video${String(n).padStart(6, "0")}`,
  title: `Part ${n}`,
  channel: "Teacher",
});

function playlist(count: number, extra: Partial<Playlist> = {}): Playlist {
  return {
    id: "PLcourse",
    title: "Rust course",
    channel: "Teacher",
    videos: Array.from({ length: count }, (_, i) => video(i + 1)),
    skipped: 0,
    ...extra,
  };
}

describe("importPlaylist", () => {
  it("makes a lesson with all videos in order, each with a new note", async () => {
    const result = await importPlaylist(data, playlist(10, { skipped: 2 }));

    expect(result).toMatchObject({ created: true, added: 10, skipped: 2 });
    expect(result.lesson).toMatchObject({
      title: "Rust course",
      description: "From the YouTube playlist by Teacher",
      youtubePlaylistId: "PLcourse",
      videoCount: 10,
    });
    const items = await data.items.listByLesson(result.lesson.id);
    expect(items.map((i) => i.videoTitle)).toEqual(
      Array.from({ length: 10 }, (_, i) => `Part ${i + 1}`),
    );
    expect(items[0]).toMatchObject({
      channel: "Teacher",
      metaFetched: true,
      noteMarkdown: noteTemplate("Part 1", "video000001"),
    });
  });

  it("adds only new videos when the same playlist is imported again", async () => {
    const first = await importPlaylist(data, playlist(3));
    const [one] = await data.items.listByLesson(first.lesson.id);
    await data.items.updateNote(one.id, "my own note");

    const again = await importPlaylist(data, playlist(5));

    expect(again).toMatchObject({ created: false, added: 2 });
    expect(again.lesson.id).toBe(first.lesson.id);
    const items = await data.items.listByLesson(first.lesson.id);
    expect(items.map((i) => i.youtubeVideoId)).toEqual(
      [1, 2, 3, 4, 5].map((n) => video(n).videoId),
    );
    expect(items[0].noteMarkdown).toBe("my own note");
    expect(await data.lessons.list()).toHaveLength(1);
  });

  it("keeps a video that is twice in the playlist once", async () => {
    const result = await importPlaylist(
      data,
      playlist(0, { videos: [video(1), video(2), video(1)] }),
    );
    expect(result.added).toBe(2);
  });

  it("does not touch a lesson made by hand", async () => {
    await data.lessons.create({ title: "Rust course" });
    const result = await importPlaylist(data, playlist(1));
    expect(result.created).toBe(true);
    expect(await data.lessons.list()).toHaveLength(2);
  });
});
