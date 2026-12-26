import type { Data } from "@/app/DataProvider";
import type { LessonItem } from "@/data/lessonItems";
import { fetchVideoMeta } from "@/lib/youtube/meta";
import { parseYouTubeVideoId, youtubeWatchUrl } from "@/lib/youtube/videoId";

/** The note every new video starts with. */
export function noteTemplate(title: string, videoId: string): string {
  return [
    `# ${title}`,
    `> Source: ${youtubeWatchUrl(videoId)}`,
    "",
    "## Summary",
    "",
    "## Key points",
    "- [00:00] ",
    "",
    "## Questions",
    "",
    "## Takeaways",
    "",
  ].join("\n");
}

export type AddVideoResult =
  { ok: true; item: LessonItem; titleMissing: boolean } | { ok: false; error: string };

/**
 * Adds the video behind `link` to the lesson, with a new note. Title and channel come from
 * YouTube; when offline the video is added anyway and the title is fetched later.
 */
export async function addVideo(
  data: Data,
  lessonId: string,
  link: string,
): Promise<AddVideoResult> {
  const videoId = parseYouTubeVideoId(link);
  if (!videoId) {
    return { ok: false, error: "That's not a YouTube video link" };
  }
  const existing = await data.items.listByLesson(lessonId);
  if (existing.some((i) => i.youtubeVideoId === videoId)) {
    return { ok: false, error: "This video is already in the lesson" };
  }

  const result = await fetchVideoMeta(videoId);
  if (!result.ok) {
    switch (result.error.kind) {
      case "notFound":
      case "invalidId":
        return { ok: false, error: "YouTube doesn't know this video (removed or private?)" };
      case "notEmbeddable":
        return { ok: false, error: "The owner doesn't allow playing this video outside YouTube" };
    }
  }

  const title = result.ok ? result.meta.title : videoId;
  const item = await data.items.add({
    lessonId,
    youtubeVideoId: videoId,
    videoTitle: title,
    channel: result.ok ? result.meta.channel : "",
    metaFetched: result.ok,
    noteMarkdown: noteTemplate(title, videoId),
  });
  return { ok: true, item, titleMissing: !result.ok };
}

/**
 * Tries again to fetch titles that couldn't be fetched before (e.g. offline). A note that is
 * still the untouched template gets the real title too. Returns how many were updated.
 */
export async function refreshMissingTitles(data: Data, items: LessonItem[]): Promise<number> {
  let updated = 0;
  for (const item of items.filter((i) => !i.metaFetched)) {
    const result = await fetchVideoMeta(item.youtubeVideoId);
    if (!result.ok) continue;
    await data.items.updateMeta(item.id, {
      videoTitle: result.meta.title,
      channel: result.meta.channel,
    });
    if (item.noteMarkdown === noteTemplate(item.videoTitle, item.youtubeVideoId)) {
      await data.items.updateNote(item.id, noteTemplate(result.meta.title, item.youtubeVideoId));
    }
    updated++;
  }
  return updated;
}

/** `ids` with the item at `from` moved to `to`. */
export function moveId(ids: string[], from: number, to: number): string[] {
  const next = [...ids];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
