/**
 * Timestamps in notes: `[mm:ss]` or `[h:mm:ss]` in the Markdown (still readable in HackMD).
 */

/** `[1:02]`, `[01:02]`, `[1:02:03]`; not a Markdown link like `[1:02](url)`. */
const TIMESTAMP = /\[(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\](?!\()/g;

/** `83` → `01:23`, `3723` → `1:02:03`. Negative or broken times count as 0. */
export function formatTime(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** The text that goes into the note, e.g. `[01:23]`. */
export function timestampText(seconds: number): string {
  return `[${formatTime(seconds)}]`;
}

export interface FoundTimestamp {
  /** Where the `[` is. */
  start: number;
  /** Just after the `]`. */
  end: number;
  seconds: number;
}

/** Seconds of a valid time, or null (seconds over 59, or minutes over 59 when hours are given). */
function toSeconds(h: string | undefined, m: string, s: string): number | null {
  const hours = h === undefined ? 0 : Number(h);
  const minutes = Number(m);
  const secs = Number(s);
  if (secs > 59) return null;
  if (h !== undefined && minutes > 59) return null;
  return hours * 3600 + minutes * 60 + secs;
}

/** All valid timestamps in `text`, in order. Invalid ones (e.g. `[1:75]`) are left out. */
export function findTimestamps(text: string): FoundTimestamp[] {
  const found: FoundTimestamp[] = [];
  for (const match of text.matchAll(TIMESTAMP)) {
    const seconds = toSeconds(match[1], match[2], match[3]);
    if (seconds === null) continue;
    found.push({ start: match.index, end: match.index + match[0].length, seconds });
  }
  return found;
}

/** Seconds of a single timestamp like `[01:23]`, or null. */
export function parseTimestamp(text: string): number | null {
  const [only] = findTimestamps(text.trim());
  return only && only.start === 0 && only.end === text.trim().length ? only.seconds : null;
}
