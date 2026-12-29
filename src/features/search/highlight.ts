export interface TextPart {
  text: string;
  /** One of the search words */
  hit: boolean;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Finds any of the words, any case; longer words first, so they win over their own parts. */
function wordsPattern(words: string[]): RegExp | null {
  const parts = words
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);
  return parts.length > 0 ? new RegExp(parts.join("|"), "giu") : null;
}

/** `text` cut into parts, the search words marked as hits. */
export function highlightParts(text: string, words: string[]): TextPart[] {
  const pattern = wordsPattern(words);
  if (!pattern || !text) return text ? [{ text, hit: false }] : [];
  const parts: TextPart[] = [];
  let at = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > at) parts.push({ text: text.slice(at, match.index), hit: false });
    parts.push({ text: match[0], hit: true });
    at = match.index + match[0].length;
  }
  if (at < text.length) parts.push({ text: text.slice(at), hit: false });
  return parts;
}

/** Where the first search word is in `text`, or -1. */
export function firstHit(text: string, words: string[]): { index: number; length: number } | null {
  const pattern = wordsPattern(words);
  const match = pattern ? pattern.exec(text) : null;
  return match ? { index: match.index, length: match[0].length } : null;
}

/**
 * A short piece of the note around the first search word, on one line, with "…" where it was
 * cut. The note's start when no word is in it (the title matched).
 */
export function snippet(note: string, words: string[], radius = 80): string {
  const flat = note.replace(/\s+/g, " ").trim();
  const hit = firstHit(flat, words);
  if (!hit) return flat.length > radius * 2 ? `${flat.slice(0, radius * 2).trimEnd()}…` : flat;
  let start = Math.max(0, hit.index - radius);
  let end = Math.min(flat.length, hit.index + hit.length + radius);
  // Don't cut words in half when there are spaces nearby
  if (start > 0) {
    const space = flat.indexOf(" ", start);
    if (space !== -1 && space < hit.index) start = space + 1;
  }
  if (end < flat.length) {
    const space = flat.lastIndexOf(" ", end);
    if (space > hit.index + hit.length) end = space;
  }
  return `${start > 0 ? "…" : ""}${flat.slice(start, end)}${end < flat.length ? "…" : ""}`;
}
