import { useCallback } from "react";
import MDEditor from "@uiw/react-md-editor";
import { CheckIcon, LoaderIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/app/DataProvider";
import { cn } from "@/lib/utils";
import { queueSave } from "./saveQueue";
import { useAutosave, type SaveStatus } from "./useAutosave";

/** Edits a video's note (Markdown, with preview) and saves it by itself. */
export function NoteEditor({ itemId, initial }: { itemId: string; initial: string }) {
  const { items } = useData();
  const save = useCallback(
    (text: string) => queueSave(itemId, () => items.updateNote(itemId, text)),
    [items, itemId],
  );
  const { text, setText, status } = useAutosave(initial, save, (e) =>
    toast.error(`Couldn't save the note: ${String(e)}`),
  );

  return (
    <div className="flex h-full min-h-96 flex-col" data-color-mode="light">
      <div className="flex h-7 shrink-0 items-center justify-end px-3">
        <SaveStatusLabel status={status} />
      </div>
      <MDEditor
        value={text}
        onChange={(value) => setText(value ?? "")}
        preview="edit"
        height="100%"
        visibleDragbar={false}
        className="min-h-0 flex-1 rounded-none! border-x-0! border-b-0! shadow-none!"
        textareaProps={{ "aria-label": "Note", placeholder: "Write your note in Markdown…" }}
      />
    </div>
  );
}

function SaveStatusLabel({ status }: { status: SaveStatus }) {
  const label = {
    saved: "Saved",
    unsaved: "Saving…",
    saving: "Saving…",
    error: "Couldn't save",
  }[status];
  const Icon = status === "saved" ? CheckIcon : status === "error" ? TriangleAlertIcon : LoaderIcon;
  return (
    <span
      role="status"
      className={cn(
        "flex items-center gap-1 text-xs",
        status === "error" ? "text-destructive" : "text-muted-foreground",
      )}
    >
      <Icon className={cn("size-3", status !== "saved" && status !== "error" && "animate-spin")} />
      {label}
    </span>
  );
}
