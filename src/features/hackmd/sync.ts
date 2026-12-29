import type { LessonItemsRepo } from "@/data/lessonItems";
import type { HackmdNote } from "@/lib/hackmdCommands";
import { seenAt } from "./notes";

/** What sync needs from HackMD (the real commands, or fakes in tests). */
export interface HackmdApi {
  note: (id: string) => Promise<HackmdNote>;
  update: (id: string, content: string) => Promise<void>;
}

export interface Conflict {
  /** The app's copy, with changes not sent to HackMD */
  mine: string;
  /** HackMD's text, changed there meanwhile */
  theirs: string;
  theirsSeenAt: string | null;
}

export type SyncResult =
  /** Nothing to do, or the app's changes were sent */
  | { kind: "synced" }
  /** HackMD had newer text and the app had no changes: the copy now has HackMD's text */
  | { kind: "tookRemote" }
  /** Both changed: the user decides */
  | ({ kind: "conflict" } & Conflict)
  /** HackMD couldn't be reached (or refused): the copy is kept and sent later */
  | { kind: "failed"; error: unknown };

/** HackMD may store line ends and the final newline differently. */
export function sameText(a: string, b: string): boolean {
  const norm = (s: string) => s.replace(/\r\n/g, "\n").trimEnd();
  return norm(a) === norm(b);
}

/**
 * Brings the app's copy and HackMD together. HackMD changed meanwhile if its text differs from
 * the text of the last sync; then the app's unsent changes would overwrite it, so it asks.
 */
export async function syncNote(
  items: LessonItemsRepo,
  hackmd: HackmdApi,
  itemId: string,
): Promise<SyncResult> {
  const item = await items.get(itemId);
  if (!item || item.noteSource !== "hackmd" || !item.hackmdNoteId) return { kind: "synced" };

  let remote: HackmdNote;
  try {
    remote = await hackmd.note(item.hackmdNoteId);
  } catch (error) {
    return { kind: "failed", error };
  }
  const base = item.hackmdBase ?? item.noteMarkdown;
  const remoteChanged = !sameText(remote.content, base);

  if (remoteChanged) {
    if (sameText(remote.content, item.noteMarkdown)) {
      // Both have the same text already (maybe with other line ends)
      await items.markSynced(itemId, item.noteMarkdown, seenAt(remote));
      return { kind: "synced" };
    }
    if (item.hackmdDirty) {
      return {
        kind: "conflict",
        mine: item.noteMarkdown,
        theirs: remote.content,
        theirsSeenAt: seenAt(remote),
      };
    }
    await items.takeRemote(itemId, remote.content, seenAt(remote));
    return { kind: "tookRemote" };
  }

  if (!item.hackmdDirty) return { kind: "synced" };
  try {
    await hackmd.update(item.hackmdNoteId, item.noteMarkdown);
  } catch (error) {
    return { kind: "failed", error };
  }
  await items.markSynced(itemId, item.noteMarkdown, seenAt(remote));
  return { kind: "synced" };
}

/** Ends a conflict: send the app's text, or take HackMD's. */
export async function resolveConflict(
  items: LessonItemsRepo,
  hackmd: HackmdApi,
  itemId: string,
  conflict: Conflict,
  choice: "mine" | "theirs",
): Promise<void> {
  const item = await items.get(itemId);
  if (!item?.hackmdNoteId) return;
  if (choice === "theirs") {
    await items.takeRemote(itemId, conflict.theirs, conflict.theirsSeenAt);
  } else {
    await hackmd.update(item.hackmdNoteId, conflict.mine);
    await items.markSynced(itemId, conflict.mine, conflict.theirsSeenAt);
  }
}
