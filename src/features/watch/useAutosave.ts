import { useCallback, useEffect, useRef, useState } from "react";
import { onBeforeClose } from "@/lib/beforeClose";

/** How long after the last key press the note is saved. */
export const AUTOSAVE_DELAY_MS = 1000;

export type SaveStatus = "saved" | "unsaved" | "saving" | "error";

/**
 * Keeps `text` and saves it a second after typing stops, when the component goes away (leaving the
 * page, another video) and before the window closes.
 */
export function useAutosave(
  initial: string,
  save: (text: string) => Promise<void>,
  onError?: (error: unknown) => void,
) {
  const [text, setTextState] = useState(initial);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const latest = useRef(initial);
  const saved = useRef(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saveRef = useRef(save);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    saveRef.current = save;
    onErrorRef.current = onError;
  });

  /** Saves now if there are changes. Safe to call at any time, also after unmounting. */
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const value = latest.current;
    if (value === saved.current) return;
    const before = saved.current;
    saved.current = value;
    setStatus("saving");
    try {
      await saveRef.current(value);
      if (latest.current === value) setStatus("saved");
    } catch (e) {
      // Not saved: the next change or flush tries again
      if (saved.current === value) saved.current = before;
      setStatus("error");
      onErrorRef.current?.(e);
    }
  }, []);

  const setText = useCallback(
    (value: string) => {
      latest.current = value;
      setTextState(value);
      setStatus(value === saved.current ? "saved" : "unsaved");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), AUTOSAVE_DELAY_MS);
    },
    [flush],
  );

  // Before the window closes, and when the component goes away
  useEffect(() => {
    const remove = onBeforeClose(flush);
    return () => {
      remove();
      void flush();
    };
  }, [flush]);

  /** The text right now, including changes not rendered yet. */
  const getText = useCallback(() => latest.current, []);

  return { text, setText, getText, status, flush };
}
