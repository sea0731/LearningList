import { useCallback, useEffect, useRef, useState } from "react";
import { useData } from "@/app/DataProvider";
import { savesDone } from "@/features/watch/saveQueue";
import { onBeforeClose } from "@/lib/beforeClose";
import { hackmdCommands } from "@/lib/hackmdCommands";
import { describeHackmdError } from "@/lib/hackmdErrors";
import { resolveConflict, syncNote, type Conflict } from "./sync";

/** How long after the last save the note is sent to HackMD (each send is two API calls). */
export const SYNC_DELAY_MS = 5000;

export type SyncState =
  | { phase: "checking" }
  | { phase: "sending" }
  | { phase: "synced" }
  | { phase: "failed"; message: string }
  | { phase: "conflict"; conflict: Conflict };

/**
 * Keeps a linked note in sync with HackMD: checks when the video opens, sends a few seconds
 * after the note was saved, and before the window closes or the page is left.
 */
export function useHackmdSync(
  itemId: string,
  linked: boolean,
  /** The app's copy was replaced by HackMD's text: reload the editor. */
  onReplaced: () => void,
) {
  const { items } = useData();
  const [state, setState] = useState<SyncState>({ phase: "checking" });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef(false);
  const running = useRef<Promise<void> | null>(null);
  const onReplacedRef = useRef(onReplaced);
  // For starting again after a run (a callback can't name itself)
  const rerun = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    onReplacedRef.current = onReplaced;
  });

  const run = useCallback(async (): Promise<void> => {
    clearTimeout(timer.current);
    pending.current = false;
    // One at a time; a request while one runs starts again after it
    if (running.current) {
      pending.current = true;
      return running.current;
    }
    const work = (async () => {
      setState((s) => (s.phase === "checking" ? s : { phase: "sending" }));
      await savesDone(itemId);
      const result = await syncNote(items, hackmdCommands, itemId).catch(
        (error: unknown) => ({ kind: "failed", error }) as const,
      );
      switch (result.kind) {
        case "synced":
          setState({ phase: "synced" });
          break;
        case "tookRemote":
          setState({ phase: "synced" });
          onReplacedRef.current();
          break;
        case "conflict":
          setState({ phase: "conflict", conflict: result });
          break;
        case "failed":
          setState({ phase: "failed", message: describeHackmdError(result.error) });
          break;
      }
    })();
    running.current = work;
    try {
      await work;
    } finally {
      running.current = null;
      if (pending.current) void rerun.current();
    }
  }, [items, itemId]);
  useEffect(() => {
    rerun.current = run;
  }, [run]);

  /** Sends a while after the last save. */
  const schedule = useCallback(() => {
    if (!linked) return;
    clearTimeout(timer.current);
    pending.current = true;
    timer.current = setTimeout(() => void run(), SYNC_DELAY_MS);
  }, [linked, run]);

  // Check when the video opens
  useEffect(() => {
    if (linked) void run();
  }, [linked, run]);

  // Send what's waiting before the window closes, and when leaving the video
  useEffect(() => {
    if (!linked) return;
    const flush = async () => {
      if (pending.current) await run();
    };
    const remove = onBeforeClose(flush);
    return () => {
      remove();
      void flush();
    };
  }, [linked, run]);

  const resolve = useCallback(
    async (choice: "mine" | "theirs") => {
      if (state.phase !== "conflict") return;
      setState({ phase: "sending" });
      try {
        await resolveConflict(items, hackmdCommands, itemId, state.conflict, choice);
        setState({ phase: "synced" });
        if (choice === "theirs") onReplacedRef.current();
      } catch (e) {
        setState({ phase: "failed", message: describeHackmdError(e) });
      }
    },
    [items, itemId, state],
  );

  return { state, schedule, retry: run, resolve };
}
