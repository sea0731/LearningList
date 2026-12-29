import { lazy, Suspense, useState, type RefObject } from "react";
import { useSearchParams } from "react-router";
import { useData } from "@/app/DataProvider";
import { searchWords } from "@/data/search";
import { HackmdMenu } from "@/features/hackmd/HackmdMenu";
import { SyncStatus } from "@/features/hackmd/SyncStatus";
import { useHackmdSync } from "@/features/hackmd/useHackmdSync";
import { useAsync } from "@/lib/useAsync";
import type { NoteEditorProps, NoteHandle } from "./NoteEditor";
import { savesDone } from "./saveQueue";

// The editor is big (Markdown + code highlighting), so it's loaded when a video is first opened
const NoteEditor = lazy(() => import("./NoteEditor").then((m) => ({ default: m.NoteEditor })));

/** The video's note, read fresh from the database (after any save of it still running). */
export function NotePanel({
  itemId,
  noteRef,
  ...player
}: { itemId: string; noteRef: RefObject<NoteHandle | null> } & Pick<
  NoteEditorProps,
  "getTime" | "onSeek"
>) {
  const { items } = useData();
  // Opened from a search result (`?q=`): the editor selects the first found word
  const [params] = useSearchParams();
  const query = params.get("q") ?? "";
  // Bumped when the text was replaced outside the editor (HackMD link, unlink)
  const [version, setVersion] = useState(0);
  const note = useAsync(async () => {
    await savesDone(itemId);
    // The version goes with the text it was loaded for, so the editor restarts with that text
    return { item: await items.get(itemId), version };
  }, [items, itemId, version]);

  const loadedItem = note.data?.item;
  const linked = loadedItem?.noteSource === "hackmd" && !!loadedItem.hackmdNoteId;
  const sync = useHackmdSync(itemId, linked, () => setVersion((v) => v + 1));

  if (note.error) {
    return (
      <p className="text-destructive p-4 text-sm">Couldn't load the note: {String(note.error)}</p>
    );
  }
  if (!note.data?.item) return null;
  const { item, version: loaded } = note.data;
  return (
    <Suspense fallback={<p className="text-muted-foreground p-4 text-sm">Loading the editor…</p>}>
      <NoteEditor
        // A new editor when the text was replaced, so it starts from the new text
        key={`${item.id}:${loaded}`}
        itemId={itemId}
        initial={item.noteMarkdown}
        noteRef={noteRef}
        header={
          <>
            <HackmdMenu item={item} noteRef={noteRef} onChanged={() => setVersion((v) => v + 1)} />
            {linked && (
              <SyncStatus
                state={sync.state}
                onRetry={() => void sync.retry()}
                onResolve={(choice) => void sync.resolve(choice)}
              />
            )}
          </>
        }
        onSaved={sync.schedule}
        // While HackMD is checked for a newer text, typing could get lost
        readOnly={linked && sync.state.phase === "checking"}
        highlight={query ? searchWords(query) : undefined}
        {...player}
      />
    </Suspense>
  );
}
