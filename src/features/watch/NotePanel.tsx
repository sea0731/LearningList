import { lazy, Suspense } from "react";
import { useData } from "@/app/DataProvider";
import { useAsync } from "@/lib/useAsync";
import type { NoteEditorProps } from "./NoteEditor";
import { savesDone } from "./saveQueue";

// The editor is big (Markdown + code highlighting), so it's loaded when a video is first opened
const NoteEditor = lazy(() => import("./NoteEditor").then((m) => ({ default: m.NoteEditor })));

/** The video's note, read fresh from the database (after any save of it still running). */
export function NotePanel({
  itemId,
  ...player
}: { itemId: string } & Pick<NoteEditorProps, "getTime" | "onSeek" | "noteRef">) {
  const { items } = useData();
  const note = useAsync(async () => {
    await savesDone(itemId);
    return items.get(itemId);
  }, [items, itemId]);

  if (note.error) {
    return (
      <p className="text-destructive p-4 text-sm">Couldn't load the note: {String(note.error)}</p>
    );
  }
  if (!note.data) return null;
  return (
    <Suspense fallback={<p className="text-muted-foreground p-4 text-sm">Loading the editor…</p>}>
      <NoteEditor itemId={itemId} initial={note.data.noteMarkdown} {...player} />
    </Suspense>
  );
}
