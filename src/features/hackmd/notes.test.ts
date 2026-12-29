import { describe, expect, it } from "vitest";
import type { HackmdNoteSummary } from "@/lib/hackmdCommands";
import { hackmdUrl, searchNotes, seenAt } from "./notes";

const note = (id: string, title: string, tags: string[], changed: number): HackmdNoteSummary => ({
  id,
  title,
  tags,
  lastChangedAt: changed,
  publishLink: null,
});

describe("searchNotes", () => {
  const notes = [
    note("a", "Rust ownership", ["rust"], 1),
    note("b", "Borrowing", ["rust", "memory"], 3),
    note("c", "Cooking", [], 2),
  ];

  it("finds every word in the title or tags, newest first", () => {
    expect(searchNotes(notes, "rust").map((n) => n.id)).toEqual(["b", "a"]);
    expect(searchNotes(notes, "RUST memory").map((n) => n.id)).toEqual(["b"]);
    expect(searchNotes(notes, "").map((n) => n.id)).toEqual(["b", "c", "a"]);
  });
});

describe("helpers", () => {
  it("builds the HackMD link and the seen time", () => {
    expect(hackmdUrl({ id: "AbC-12" })).toBe("https://hackmd.io/AbC-12");
    expect(seenAt({ lastChangedAt: 1700 })).toBe("1700");
    expect(seenAt({ lastChangedAt: null })).toBeNull();
  });
});
