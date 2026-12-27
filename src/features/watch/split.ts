/** Share of the width the note gets on the watch page (the video gets the rest). */
export const SPLIT_DEFAULT = 0.5;
export const SPLIT_MIN = 0.2;
export const SPLIT_MAX = 0.8;
/** How far one arrow-key press moves the divider. */
export const SPLIT_STEP = 0.02;

export function clampSplit(fraction: number): number {
  if (!Number.isFinite(fraction)) return SPLIT_DEFAULT;
  return Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, fraction));
}

/** The stored setting, or the default when there is none or it's broken. */
export function parseSplit(text: string | null): number {
  if (text === null || text.trim() === "") return SPLIT_DEFAULT;
  return clampSplit(Number(text));
}

/** The split for a pointer at `clientX` over a box starting at `left` that is `width` wide. */
export function splitAt(clientX: number, box: { left: number; width: number }): number {
  if (box.width <= 0) return SPLIT_DEFAULT;
  return clampSplit((clientX - box.left) / box.width);
}

/** Where `id` is in the list, and the items before and after it. */
export function neighbours<T extends { id: string }>(
  items: T[],
  id: string,
): { index: number; previous: T | null; next: T | null } {
  const index = items.findIndex((i) => i.id === id);
  if (index < 0) return { index, previous: null, next: null };
  return {
    index,
    previous: items[index - 1] ?? null,
    next: items[index + 1] ?? null,
  };
}
