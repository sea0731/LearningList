import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  type ComponentProps,
  type ReactNode,
  type Ref,
} from "react";
import MDEditor, { getCommands, getExtraCommands, type ICommand } from "@uiw/react-md-editor";
import rehypeSanitize from "rehype-sanitize";
import { CheckIcon, ClockIcon, LoaderIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/app/DataProvider";
import { useColorMode } from "@/app/colorMode";
import { appendBlock, registerOpenNote } from "@/features/mcp/openNotes";
import { firstHit } from "@/features/search/highlight";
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
  /** Called after each save (e.g. to send the note to HackMD a bit later). */
  onSaved?: () => void;
  /** No typing for now (e.g. while HackMD is checked for a newer text). */
  readOnly?: boolean;
  /** Search words (from a search result): the first one found is selected in the note. */
  highlight?: string[];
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
export function NoteEditor({
  itemId,
  initial,
  getTime,
  onSeek,
  noteRef,
  header,
  onSaved,
  readOnly = false,
  highlight,
}: NoteEditorProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const colorMode = useColorMode();
  const { items, studyLog } = useData();
  const save = useCallback(
    async (text: string) => {
      await queueSave(itemId, () => items.updateNote(itemId, text));
      // For the calendar; a failure here mustn't look like the note wasn't saved
      void studyLog.addNoteEdit(itemId).catch(() => {});
      onSaved?.();
    },
    [items, studyLog, itemId, onSaved],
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

  // Text from AI clients comes through here while the note is open
  useEffect(
    () => registerOpenNote(itemId, (block) => setText(appendBlock(getText(), block))),
    [itemId, setText, getText],
  );

  // Opened from a search result: select the first found word and scroll to it
  const highlightKey = highlight?.join(" ") ?? "";
  useEffect(() => {
    const textarea = boxRef.current?.querySelector("textarea");
    const hit = highlightKey ? firstHit(initial, highlightKey.split(" ")) : null;
    if (!textarea || !hit) return;
    textarea.focus({ preventScroll: true });
    textarea.setSelectionRange(hit.index, hit.index + hit.length);
    // The editor grows with its text and its box scrolls: scroll to the found line
    const area = textarea.closest(".w-md-editor-area");
    if (area) {
      const lines = initial.split("\n").length;
      const line = initial.slice(0, hit.index).split("\n").length - 1;
      area.scrollTop = Math.max(0, (line / lines) * area.scrollHeight - area.clientHeight / 3);
    }
  }, [highlightKey, initial]);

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
    <div ref={boxRef} className="flex h-full min-h-96 flex-col" data-color-mode={colorMode}>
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
        textareaProps={{
          "aria-label": "Note",
          placeholder: "Write your note in Markdown…",
          readOnly,
        }}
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
