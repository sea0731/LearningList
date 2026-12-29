import { describe, expect, it } from "vitest";
import { firstHit, highlightParts, snippet } from "./highlight";

describe("highlightParts", () => {
  it("marks every search word, any case", () => {
    expect(highlightParts("Ownership and borrowing in Rust", ["rust", "owner"])).toEqual([
      { text: "Owner", hit: true },
      { text: "ship and borrowing in ", hit: false },
      { text: "Rust", hit: true },
    ]);
  });

  it("prefers the longer word and takes regex characters literally", () => {
    expect(highlightParts("C++ and C", ["c", "c++"])).toEqual([
      { text: "C++", hit: true },
      { text: " and ", hit: false },
      { text: "C", hit: true },
    ]);
  });

  it("finds words in text without spaces", () => {
    expect(highlightParts("所有權與借用", ["借用"])).toEqual([
      { text: "所有權與", hit: false },
      { text: "借用", hit: true },
    ]);
  });

  it("leaves text without words alone", () => {
    expect(highlightParts("plain", [])).toEqual([{ text: "plain", hit: false }]);
    expect(highlightParts("", ["x"])).toEqual([]);
  });
});

describe("snippet", () => {
  const note = `# Title\n\n${"filler ".repeat(30)}the borrow checker says no ${"more ".repeat(30)}`;

  it("shows the text around the first word, on one line", () => {
    const s = snippet(note, ["borrow"], 30);
    expect(s).toMatch(/^….*the borrow checker says no.*…$/);
    expect(s).not.toContain("\n");
    expect(s.length).toBeLessThan(80);
  });

  it("shows the start when the word is not in the note", () => {
    expect(snippet("short note", ["zzz"])).toBe("short note");
    expect(snippet("a ".repeat(200), ["zzz"], 10)).toMatch(/…$/);
  });

  it("finds the first hit", () => {
    expect(firstHit("Hello World", ["world"])).toEqual({ index: 6, length: 5 });
    expect(firstHit("Hello", ["x"])).toBeNull();
  });
});
