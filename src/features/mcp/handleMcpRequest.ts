import type { Data } from "@/app/DataProvider";
import { addVideo } from "@/features/lessons/videos";
import { queueSave } from "@/features/watch/saveQueue";
import { announceChange } from "./dataChanged";
import { appendBlock, openNote } from "./openNotes";

/** A change asked by an AI client (see `src-tauri/src/mcp_bridge.rs`). */
export interface McpRequest {
  id: number;
  tool: string;
  args: Record<string, unknown>;
}

export interface McpAnswer {
  ok: boolean;
  /** For the AI: what was done, or why not */
  message: string;
  /** For the user: a short note in the app (only when something changed) */
  notice?: string;
}

const fail = (message: string): McpAnswer => ({ ok: false, message });

function text(args: Record<string, unknown>, key: string): string | null {
  const value = args[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Makes the change with the app's own code, if Settings allow it. Adds and marks only:
 * nothing is deleted or replaced.
 */
export async function handleMcpRequest(data: Data, request: McpRequest): Promise<McpAnswer> {
  if ((await data.settings.get("mcpWrites")) !== "on") {
    return fail(
      "Changes from AI clients are turned off in LearningList (Settings → AI clients (MCP)).",
    );
  }
  const { args } = request;
  switch (request.tool) {
    case "append_to_note": {
      const itemId = text(args, "video_id");
      const block = text(args, "text");
      if (!itemId || !block) return fail("A video_id and some text are needed.");
      const item = await data.items.get(itemId);
      if (!item) return fail(`No video with id ${itemId}.`);
      const lines = block.split("\n").length;
      const editor = openNote(itemId);
      if (editor) {
        // Open in the app: through the editor, which saves (and logs the edit) by itself
        editor(block);
      } else {
        // updateNote also marks a HackMD note as not sent yet
        await queueSave(itemId, async () =>
          data.items.updateNote(
            itemId,
            appendBlock((await data.items.get(itemId))!.noteMarkdown, block),
          ),
        );
        void data.studyLog.addNoteEdit(itemId).catch(() => {});
      }
      announceChange({ lessonId: item.lessonId, itemId });
      return {
        ok: true,
        message: `Added ${lines} ${lines === 1 ? "line" : "lines"} at the end of the note of “${item.videoTitle}”.${
          item.noteSource === "hackmd" ? " It goes to HackMD with the next sync." : ""
        }`,
        notice: `An AI client added to the note of “${item.videoTitle}”`,
      };
    }

    case "mark_done": {
      const itemId = text(args, "video_id");
      if (!itemId) return fail("A video_id is needed.");
      const done = args.done !== false;
      const item = await data.items.get(itemId);
      if (!item) return fail(`No video with id ${itemId}.`);
      await data.items.setDone(itemId, done);
      announceChange({ lessonId: item.lessonId, itemId, done });
      const what = done ? "done" : "not done";
      return {
        ok: true,
        message: `Marked “${item.videoTitle}” as ${what}.`,
        notice: `An AI client marked “${item.videoTitle}” as ${what}`,
      };
    }

    case "add_video": {
      const lessonId = text(args, "lesson_id");
      const url = text(args, "youtube_url");
      if (!lessonId || !url) return fail("A lesson_id and a youtube_url are needed.");
      const lesson = await data.lessons.get(lessonId);
      if (!lesson) return fail(`No lesson with id ${lessonId}.`);
      const result = await addVideo(data, lessonId, url);
      if (!result.ok) return fail(result.error);
      announceChange({ lessonId, itemId: result.item.id });
      return {
        ok: true,
        message: `Added “${result.item.videoTitle}” to “${lesson.title}” (video id ${result.item.id}).${
          result.titleMissing
            ? " Its title couldn't be fetched yet; the app tries again later."
            : ""
        }`,
        notice: `An AI client added “${result.item.videoTitle}” to “${lesson.title}”`,
      };
    }

    default:
      return fail(`LearningList doesn't know the change “${request.tool}”.`);
  }
}
