/** Watched this far (of the video's length), the video counts as done. */
export const DONE_AT = 0.95;
/** Shorter than this from the start, a video starts from the beginning again. */
export const MIN_RESUME_SECONDS = 5;

/** Where to start a video that was left at `lastPosition` seconds. */
export function resumeAt(lastPosition: number): number {
  return lastPosition >= MIN_RESUME_SECONDS ? Math.floor(lastPosition) : 0;
}

/** Near the end: the video counts as done. */
export function nearTheEnd(time: number, duration: number): boolean {
  return duration > 0 && time / duration >= DONE_AT;
}

/** The position to keep: near the end, the next time starts from the beginning. */
export function positionToKeep(time: number, duration: number): number {
  return nearTheEnd(time, duration) ? 0 : Math.max(0, time);
}
