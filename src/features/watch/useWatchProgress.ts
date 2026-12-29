import { useCallback, useEffect, useRef, type RefObject } from "react";
import { useData } from "@/app/DataProvider";
import type { LessonItem } from "@/data/lessonItems";
import { PlayerState } from "@/lib/youtube/iframeApi";
import { nearTheEnd, positionToKeep, resumeAt } from "./progress";

/** How often the position is saved while the video plays. */
export const PROGRESS_EVERY_MS = 5000;
/** Watch time is written to the study log in pieces of about this many seconds. */
export const LOG_EVERY_SECONDS = 30;

/**
 * Counts the time the video plays in the study log, and remembers where the video was left (every few seconds while it plays, and when the video is
 * left), and calls `onFinished` once when it gets near the end. Returns `startAt`, the position
 * to start a video at: where it was left, also when it was left earlier in this visit.
 */
export function useWatchProgress(
  playerRef: RefObject<YT.Player | null>,
  item: LessonItem,
  onFinished: (itemId: string) => void,
) {
  const { items, studyLog } = useData();
  /** Positions saved during this visit (the loaded items don't know them) */
  const positions = useRef(new Map<string, number>());
  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  });

  const itemId = item.id;
  const initial = item.lastPosition;

  useEffect(() => {
    let kept = positions.current.get(itemId) ?? initial;
    /** Only a video that played in this visit has a position worth keeping */
    let played = false;
    let finished = false;
    let last: { time: number; duration: number } | null = null;

    function read() {
      const player = playerRef.current;
      if (!player?.getCurrentTime) return null;
      try {
        return {
          time: player.getCurrentTime(),
          duration: player.getDuration?.() ?? 0,
          state: player.getPlayerState?.() ?? PlayerState.UNSTARTED,
        };
      } catch {
        // The player is going away
        return null;
      }
    }

    function keep(time: number, duration: number) {
      const value = positionToKeep(time, duration);
      if (Math.abs(value - kept) < 1) return;
      kept = value;
      positions.current.set(itemId, value);
      void items.savePosition(itemId, value).catch(() => {});
    }

    /** Seconds played and not written to the study log yet */
    let watched = 0;
    function logWatched() {
      if (watched <= 0) return;
      void studyLog.addWatch(itemId, watched).catch(() => {});
      watched = 0;
    }

    function tick() {
      const now = read();
      if (!now || (now.state !== PlayerState.PLAYING && now.state !== PlayerState.ENDED)) return;
      played = true;
      if (now.state === PlayerState.PLAYING) {
        // It played (about) since the last check
        watched += PROGRESS_EVERY_MS / 1000;
        if (watched >= LOG_EVERY_SECONDS) logWatched();
      }
      const time = now.state === PlayerState.ENDED ? now.duration : now.time;
      last = { time, duration: now.duration };
      if (!finished && (now.state === PlayerState.ENDED || nearTheEnd(time, now.duration))) {
        finished = true;
        onFinishedRef.current(itemId);
      }
      keep(time, now.duration);
    }

    const timer = window.setInterval(tick, PROGRESS_EVERY_MS);
    return () => {
      window.clearInterval(timer);
      // Leaving the video: keep where it is now (or was at the last check)
      const now = read();
      if (now && now.state !== PlayerState.UNSTARTED && now.state !== PlayerState.CUED) {
        played = true;
        last = { time: now.time, duration: now.duration };
      }
      if (played && last) keep(last.time, last.duration);
      logWatched();
    };
  }, [items, studyLog, playerRef, itemId, initial]);

  return useCallback(
    (it: LessonItem) => resumeAt(positions.current.get(it.id) ?? it.lastPosition),
    [],
  );
}
