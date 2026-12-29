import type { Data } from "@/app/DataProvider";
import { localDay } from "@/data/studyLog";
import { noteTemplate } from "@/features/lessons/videos";

/**
 * Once: notes written before the study log existed count as edited on the day of their last
 * change. (Only the last change is known; an untouched note from the template doesn't count.)
 * Returns how many notes were added.
 */
export async function fillStudyLogFromNotes(data: Data): Promise<number> {
  if (await data.settings.get("studyLogNotesFilled")) return 0;
  const notes = await data.db.select<{
    id: string;
    youtube_video_id: string;
    video_title: string;
    note_markdown: string;
    updated_at: string;
  }>(
    `SELECT i.id, i.youtube_video_id, i.video_title, i.note_markdown, i.updated_at
     FROM lesson_items i
     WHERE NOT EXISTS (SELECT 1 FROM study_log s WHERE s.lesson_item_id = i.id AND s.note_edits > 0)`,
  );
  let added = 0;
  for (const n of notes) {
    const written =
      n.note_markdown.trim() !== "" &&
      n.note_markdown !== noteTemplate(n.video_title, n.youtube_video_id);
    if (!written) continue;
    await data.studyLog.addNoteEdit(n.id, localDay(new Date(n.updated_at)));
    added++;
  }
  await data.settings.set("studyLogNotesFilled", new Date().toISOString());
  return added;
}
