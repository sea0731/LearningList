import type { HackmdNoteSummary } from "@/lib/hackmdCommands";

/** Where a HackMD note opens in the browser. */
export function hackmdUrl(note: { id: string; publishLink?: string | null }): string {
  return `https://hackmd.io/${encodeURIComponent(note.id)}`;
}

/** HackMD's change time, as stored in `hackmd_seen_at`. */
export function seenAt(note: { lastChangedAt: number | null }): string | null {
  return note.lastChangedAt === null ? null : String(note.lastChangedAt);
}

/** Notes whose title or tags contain every word of `query`, most recently changed first. */
export function searchNotes(notes: HackmdNoteSummary[], query: string): HackmdNoteSummary[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return notes
    .filter((n) => {
      const text = `${n.title} ${n.tags.join(" ")}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => (b.lastChangedAt ?? 0) - (a.lastChangedAt ?? 0));
}
