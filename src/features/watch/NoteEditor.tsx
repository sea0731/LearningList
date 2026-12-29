import {
  useCallback,
  useImperativeHandle,
  useMemo,
  type ComponentProps,
  type ReactNode,
  type Ref,
} from "react";
import MDEditor, { getCommands, getExtraCommands, type ICommand } from "@uiw/react-md-editor";
import rehypeSanitize from "rehype-sanitize";
import { CheckIcon, ClockIcon, LoaderIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/app/DataProvider";
import { cn } from "@/lib/utils";
import { addToQuestions } from "./noteQuestions";
import { PreviewLink } from "./PreviewLink";
import { rehypeTimestamps } from "./rehypeTimestamps";
import { queueSave } from "./saveQueue";
import { timestampText } from "./timestamps";
import { useAutosave, type SaveStatus } from "./useAutosave";

export interface NoteEditorProps {
  itemId: string;
  initial: string;
  /** The player's current time in seconds (for Insert time). */
  getTime: () => number;
  /** Jump the video to this time (a timestamp in the preview was clicked). */
  onSeek: (seconds: number) => void;
  /** Lets the page add text to the note through the editor (so it's saved like typing). */
  noteRef?: Ref<NoteHandle>;
  /** Shown at the left of the bar above the editor (e.g. the HackMD menu). */
  header?: ReactNode;
}

export interface NoteHandle {
  /** Adds a block under the note's `## Questions` heading. */
  addQuestion: (block: string) => void;
  /** The text right now, saved or not. */
  getText: () => string;
  /** Saves now, if there are changes. */
  flush: () => Promise<void>;
}

/** Edits a video's note (Markdown, with preview) and saves it by itself. */
export function NoteEditor({ itemId, initial, getTime, onSeek, noteRef, header }: NoteEditorProps) {
  const { items } = useData();
  const save = useCallback(
    (text: string) => queueSave(itemId, () => items.updateNote(itemId, text)),
    [items, itemId],
  );
  const { text, setText, getText, status, flush } = useAutosave(initial, save, (e) =>
    toast.error(`Couldn't save the note: ${String(e)}`),
  );

  useImperativeHandle(
    noteRef,
    () => ({
      addQuestion: (block) => setText(addToQuestions(getText(), block)),
      getText,
      flush,
    }),
    [setText, getText, flush],
  );

  // `getTime` and `onSeek` are stable (useCallback in the watch page), so these are made once
  const commands = useMemo<ICommand[]>(
    () => [insertTimeCommand(getTime), ...getCommands()],
    [getTime],
  );
  const previewOptions = useMemo(
    () => ({
      // Sanitize first: notes can come from elsewhere (HackMD), and the app can call Rust
      rehypePlugins: [rehypeSanitize, rehypeTimestamps],
      components: {
        a: (props: ComponentProps<"a"> & { node?: unknown }) => (
          <PreviewLink {...props} onSeek={onSeek} />
        ),
      },
    }),
    [onSeek],
  );

  return (
    <div className="flex h-full min-h-96 flex-col" data-color-mode="light">
      <div className="flex h-8 shrink-0 items-center gap-2 px-3">
        {header}
        <span className="ml-auto">
          <SaveStatusLabel status={status} />
        </span>
      </div>
      <MDEditor
        value={text}
        onChange={(value) => setText(value ?? "")}
        preview="edit"
        height="100%"
        visibleDragbar={false}
        commands={commands}
        extraCommands={getExtraCommands()}
        previewOptions={previewOptions}
        className="min-h-0 flex-1 rounded-none! border-x-0! border-b-0! shadow-none!"
        textareaProps={{ "aria-label": "Note", placeholder: "Write your note in Markdown…" }}
      />
    </div>
  );
}

/** Toolbar button and Ctrl+Shift+T: writes the player's current time at the cursor. */
function insertTimeCommand(getTime: () => number): ICommand {
  return {
    name: "insertTime",
    keyCommand: "insertTime",
    shortcuts: "ctrlcmd+shift+t",
    buttonProps: {
      "aria-label": "Insert time (Ctrl+Shift+T)",
      title: "Insert time (Ctrl+Shift+T)",
    },
    icon: <ClockIcon className="size-3" />,
    execute: (_state, api) => {
      api.replaceSelection(`${timestampText(getTime())} `);
    },
  };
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
