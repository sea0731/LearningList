import { useEffect, useState, type RefObject } from "react";
import { Link } from "react-router";
import {
  ChevronDownIcon,
  ExternalLinkIcon,
  LinkIcon,
  LoaderIcon,
  UnlinkIcon,
  UploadIcon,
} from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
import { useData } from "@/app/DataProvider";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { LessonItem } from "@/data/lessonItems";
import type { NoteHandle } from "@/features/watch/NoteEditor";
import { savesDone } from "@/features/watch/saveQueue";
import { hackmdCommands, type HackmdNoteSummary } from "@/lib/hackmdCommands";
import { describeHackmdError } from "@/lib/hackmdErrors";
import { hackmdUrl, searchNotes, seenAt } from "./notes";

export interface HackmdMenuProps {
  item: LessonItem;
  noteRef: RefObject<NoteHandle | null>;
  /** The note's text or link changed outside the editor: load it again. */
  onChanged: () => void;
}

/** The note's HackMD menu: link, create, open, unlink. */
export function HackmdMenu({ item, noteRef, onChanged }: HackmdMenuProps) {
  const { items } = useData();
  const [connected, setConnected] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const linked = item.noteSource === "hackmd" && item.hackmdNoteId !== null;

  useEffect(() => {
    hackmdCommands
      .status()
      .then((s) => setConnected(s.connected))
      .catch(() => setConnected(false));
  }, []);

  /** Saves what was typed, so nothing is lost when the text is replaced. */
  async function settle(): Promise<string> {
    await noteRef.current?.flush();
    await savesDone(item.id);
    return noteRef.current?.getText() ?? (await items.get(item.id))?.noteMarkdown ?? "";
  }

  async function run(work: () => Promise<string>) {
    setBusy(true);
    try {
      toast.success(await work());
      onChanged();
    } catch (e) {
      toast.error(describeHackmdError(e));
    } finally {
      setBusy(false);
    }
  }

  const createInHackmd = () =>
    run(async () => {
      const text = await settle();
      const note = await hackmdCommands.create(text);
      await items.linkHackmd(item.id, {
        noteId: note.id,
        content: note.content || text,
        seenAt: seenAt(note),
      });
      return "Created in HackMD and linked";
    });

  const link = (summary: HackmdNoteSummary) => {
    setPicking(false);
    return run(async () => {
      await settle();
      const note = await hackmdCommands.note(summary.id);
      await items.linkHackmd(item.id, {
        noteId: note.id,
        content: note.content,
        seenAt: seenAt(note),
      });
      return `Linked to “${note.title || "HackMD note"}”`;
    });
  };

  const unlink = () => {
    setConfirmUnlink(false);
    return run(async () => {
      const local = await settle();
      // HackMD's text is the newest, unless the app has changes not sent yet
      let text = local;
      if (!(await items.get(item.id))?.hackmdDirty) {
        try {
          text = (await hackmdCommands.note(item.hackmdNoteId!)).content;
        } catch (e) {
          toast.warning(`Kept the copy in the app: ${describeHackmdError(e)}`);
        }
      }
      await items.unlinkHackmd(item.id, text);
      return "Unlinked: the note is local again";
    });
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" disabled={busy}>
            {busy ? <LoaderIcon className="animate-spin" /> : null}
            {linked ? "HackMD: linked" : "HackMD"}
            <ChevronDownIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {connected === false ? (
            <DropdownMenuItem asChild>
              <Link to="/settings">Connect HackMD in Settings…</Link>
            </DropdownMenuItem>
          ) : linked ? (
            <>
              <DropdownMenuItem
                onSelect={() => void openUrl(hackmdUrl({ id: item.hackmdNoteId! }))}
              >
                <ExternalLinkIcon /> Open in HackMD
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setConfirmUnlink(true)}>
                <UnlinkIcon /> Unlink
              </DropdownMenuItem>
            </>
          ) : (
            <>
              <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
                The note is only in the app
              </DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => setPicking(true)}>
                <LinkIcon /> Link HackMD note…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void createInHackmd()}>
                <UploadIcon /> Create in HackMD
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <PickNoteDialog open={picking} onOpenChange={setPicking} onPick={(n) => void link(n)} />

      <ConfirmDialog
        open={confirmUnlink}
        onOpenChange={setConfirmUnlink}
        title="Unlink from HackMD?"
        confirmLabel="Unlink"
        onConfirm={() => void unlink()}
      >
        The note&apos;s text is copied from HackMD into the app, and changes stop syncing. The note
        stays in your HackMD account.
      </ConfirmDialog>
    </>
  );
}

/** Lists the account's HackMD notes, with search. */
function PickNoteDialog({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (note: HackmdNoteSummary) => void;
}) {
  const [notes, setNotes] = useState<HackmdNoteSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    let current = true;
    hackmdCommands
      .notes()
      .then((list) => current && setNotes(list))
      .catch((e: unknown) => current && setError(describeHackmdError(e)));
    return () => {
      current = false;
    };
  }, [open]);

  const found = notes ? searchNotes(notes, query) : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Link a HackMD note</DialogTitle>
          <DialogDescription>
            The note in the app is replaced by the HackMD note&apos;s text, and from then on they
            stay the same.
          </DialogDescription>
        </DialogHeader>
        <Input
          aria-label="Search HackMD notes"
          placeholder="Search by title or tag…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : notes === null ? (
          <p className="text-muted-foreground text-sm">Loading your notes…</p>
        ) : found.length === 0 ? (
          <p className="text-muted-foreground text-sm">No notes found.</p>
        ) : (
          <ul className="max-h-80 overflow-auto" aria-label="HackMD notes">
            {found.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className="hover:bg-muted w-full rounded-md px-2 py-1.5 text-left text-sm"
                  onClick={() => onPick(n)}
                >
                  <div className="font-medium">{n.title || "Untitled"}</div>
                  {(n.tags.length > 0 || n.lastChangedAt) && (
                    <div className="text-muted-foreground text-xs">
                      {n.tags.map((t) => `#${t}`).join(" ")}
                      {n.lastChangedAt
                        ? ` changed ${new Date(n.lastChangedAt).toLocaleDateString()}`
                        : ""}
                    </div>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
