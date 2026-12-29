import { useEffect, useRef, type RefObject } from "react";
import { PlayerState } from "@/lib/youtube/iframeApi";

/** The watch page's keys, for titles and help. Insert time is the editor's own (Ctrl+Shift+T). */
export const SHORTCUTS = {
  playPause: "Ctrl+Shift+Space",
  next: "Alt+→",
  previous: "Alt+←",
} as const;

/** Typing goes there, so single keys like K mustn't be taken. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLInputElement && !["button", "checkbox", "radio"].includes(target.type))
  );
}

/** Plays a paused video, pauses a playing one. */
export function togglePlay(player: YT.Player | null) {
  if (!player?.getPlayerState) return;
  if (player.getPlayerState() === PlayerState.PLAYING) player.pauseVideo();
  else player.playVideo();
}

/**
 * Keys on the watch page:
 * - Ctrl+Shift+Space: play / pause (also while typing in the note); K too, when not typing
 * - Alt+→ / Alt+←: next / previous video
 */
export function useWatchShortcuts(
  playerRef: RefObject<YT.Player | null>,
  actions: { next: () => void; previous: () => void },
) {
  const actionsRef = useRef(actions);
  useEffect(() => {
    actionsRef.current = actions;
  });

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing) return;
      // Open dialogs (and their fields) keep their keys
      if (document.querySelector("[role=dialog], [role=alertdialog]")) return;
      const plain = !e.ctrlKey && !e.altKey && !e.metaKey;
      if (
        (e.code === "Space" && e.ctrlKey && e.shiftKey && !e.altKey) ||
        (e.code === "KeyK" && plain && !e.shiftKey && !isTyping(e.target))
      ) {
        e.preventDefault();
        togglePlay(playerRef.current);
      } else if (e.altKey && !e.ctrlKey && !e.shiftKey && e.key === "ArrowRight") {
        e.preventDefault();
        actionsRef.current.next();
      } else if (e.altKey && !e.ctrlKey && !e.shiftKey && e.key === "ArrowLeft") {
        // Also stops WebView2 from going back in the history
        e.preventDefault();
        actionsRef.current.previous();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [playerRef]);
}
