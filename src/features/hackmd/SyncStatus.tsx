import { CheckIcon, CloudOffIcon, LoaderIcon, TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SyncState } from "./useHackmdSync";

/** How the linked note stands with HackMD, next to the HackMD menu. */
export function SyncStatus({
  state,
  onRetry,
  onResolve,
}: {
  state: SyncState;
  onRetry: () => void;
  onResolve: (choice: "mine" | "theirs") => void;
}) {
  switch (state.phase) {
    case "checking":
      return (
        <span role="status" className="text-muted-foreground flex items-center gap-1 text-xs">
          <LoaderIcon className="size-3 animate-spin" /> Checking HackMD…
        </span>
      );
    case "sending":
      return (
        <span role="status" className="text-muted-foreground flex items-center gap-1 text-xs">
          <LoaderIcon className="size-3 animate-spin" /> Sending to HackMD…
        </span>
      );
    case "synced":
      return (
        <span role="status" className="text-muted-foreground flex items-center gap-1 text-xs">
          <CheckIcon className="size-3" /> In sync with HackMD
        </span>
      );
    case "failed":
      return (
        <span role="status" className="text-destructive flex items-center gap-1 text-xs">
          <CloudOffIcon className="size-3" />
          <span title={state.message}>Not sent to HackMD; kept in the app</span>
          <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={onRetry}>
            Try again
          </Button>
          <span className="sr-only">{state.message}</span>
        </span>
      );
    case "conflict":
      return (
        <>
          <span role="status" className="text-destructive flex items-center gap-1 text-xs">
            <TriangleAlertIcon className="size-3" /> Changed on HackMD too
          </span>
          <ConflictDialog
            mine={state.conflict.mine}
            theirs={state.conflict.theirs}
            onResolve={onResolve}
          />
        </>
      );
  }
}

/** Both versions side by side; the user picks one. */
function ConflictDialog({
  mine,
  theirs,
  onResolve,
}: {
  mine: string;
  theirs: string;
  onResolve: (choice: "mine" | "theirs") => void;
}) {
  return (
    <Dialog open>
      <DialogContent className="sm:max-w-4xl" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>The note was changed on HackMD too</DialogTitle>
          <DialogDescription>
            Both the app and HackMD have changes the other doesn&apos;t. Keep one version; the other
            is replaced. (Copy anything you need from the other one first.)
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Yours (in the app)</span>
            <textarea
              readOnly
              value={mine}
              className="border-input bg-muted h-72 resize-none rounded-md border p-2 font-mono text-xs"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">HackMD&apos;s</span>
            <textarea
              readOnly
              value={theirs}
              className="border-input bg-muted h-72 resize-none rounded-md border p-2 font-mono text-xs"
            />
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onResolve("theirs")}>
            Take HackMD&apos;s
          </Button>
          <Button onClick={() => onResolve("mine")}>Keep mine</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
