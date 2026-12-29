import type { Data } from "@/app/DataProvider";
import type { Lesson } from "@/data/lessons";
import type { Playlist } from "@/lib/youtubeAccount";
import { noteTemplate } from "./videos";

export interface ImportResult {
  lesson: Lesson;
  /** A new lesson was made (false: the playlist was imported before, and new videos added) */
  created: boolean;
  /** Videos added now */
  added: number;
  /** Deleted or private videos in the playlist, left out */
  skipped: number;
}

/**
 * Makes a lesson from a playlist: all its videos in order, each with a new note. When a lesson
 * was imported from the same playlist before, only the videos it doesn't have yet are added, at
 * the end; videos and notes already there stay as they are.
 */
export async function importPlaylist(data: Data, playlist: Playlist): Promise<ImportResult> {
  let lesson = await data.lessons.findByPlaylist(playlist.id);
  const created = lesson === null;
  lesson ??= await data.lessons.create({
    title: playlist.title || "Imported playlist",
    description: playlist.channel
      ? `From the YouTube playlist by ${playlist.channel}`
      : "From a YouTube playlist",
    youtubePlaylistId: playlist.id,
  });

  const have = new Set(
    (await data.items.listByLesson(lesson.id)).map((item) => item.youtubeVideoId),
  );
  let added = 0;
  for (const video of playlist.videos) {
    // A playlist can hold the same video twice; the lesson keeps it once
    if (have.has(video.videoId)) continue;
    have.add(video.videoId);
    const title = video.title || video.videoId;
    await data.items.add({
      lessonId: lesson.id,
      youtubeVideoId: video.videoId,
      videoTitle: title,
      channel: video.channel,
      metaFetched: Boolean(video.title),
      noteMarkdown: noteTemplate(title, video.videoId),
    });
    added++;
  }

  return {
    lesson: (await data.lessons.get(lesson.id))!,
    created,
    added,
    skipped: playlist.skipped,
  };
}
