import { useCallback, useMemo, type ComponentProps, type MouseEvent } from "react";
import MDEditor, { getCommands, getExtraCommands, type ICommand } from "@uiw/react-md-editor";
import rehypeSanitize from "rehype-sanitize";
import { CheckIcon, ClockIcon, LoaderIcon, TriangleAlertIcon } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
import { useData } from "@/app/DataProvider";
import { cn } from "@/lib/utils";
import { rehypeTimestamps, TIMESTAMP_HREF_PREFIX } from "./rehypeTimestamps";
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
}

/** Edits a video's note (Markdown, with preview) and saves it by itself. */
export function NoteEditor({ itemId, initial, getTime, onSeek }: NoteEditorProps) {
  const { items } = useData();
  const save = useCallback(
    (text: string) => queueSave(itemId, () => items.updateNote(itemId, text)),
    [items, itemId],
  );
  const { text, setText, status } = useAutosave(initial, save, (e) =>
    toast.error(`Couldn't save the note: ${String(e)}`),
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
      <div className="flex h-7 shrink-0 items-center justify-end px-3">
        <SaveStatusLabel status={status} />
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

/**
 * Links in the preview. A timestamp jumps the video; a web link opens in the browser (it would
 * otherwise replace the app in its window); `#…` links stay in the page.
 */
function PreviewLink({
  href = "",
  children,
  onSeek,
  node,
  ...rest
}: ComponentProps<"a"> & { node?: unknown; onSeek: (seconds: number) => void }) {
  function onClick(e: MouseEvent<HTMLAnchorElement>) {
    if (href.startsWith(TIMESTAMP_HREF_PREFIX)) {
      e.preventDefault();
      onSeek(Number(href.slice(TIMESTAMP_HREF_PREFIX.length)));
    } else if (/^(https?:|mailto:)/i.test(href)) {
      e.preventDefault();
      void openUrl(href);
    } else if (!href.startsWith("#")) {
      e.preventDefault();
    }
  }
  const isTime = href.startsWith(TIMESTAMP_HREF_PREFIX);
  return (
    <a
      {...rest}
      href={href}
      onClick={onClick}
      title={isTime ? "Jump the video to this time" : rest.title}
    >
      {children}
    </a>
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
