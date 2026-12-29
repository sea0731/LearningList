import { describe, expect, it } from "vitest";
import type { Lesson } from "@/data/lessons";
import type { LessonItem } from "@/data/lessonItems";
import { buildSystemPrompt, cut, NOTES_BUDGET } from "./systemPrompt";

const lesson: Lesson = {
  id: "l1",
  title: "Rust basics",
  description: "Ownership and borrowing",
  lastOpenedAt: null,
  youtubePlaylistId: null,
  createdAt: "",
  updatedAt: "",
  videoCount: 3,
  doneCount: 0,
};

const item = (id: string, title: string, note: string): LessonItem => ({
  id,
  lessonId: "l1",
  position: 0,
  youtubeVideoId: "dQw4w9WgXcQ",
  videoTitle: title,
  channel: "Teacher",
  metaFetched: true,
  noteSource: "local",
  noteMarkdown: note,
  hackmdNoteId: null,
  hackmdSeenAt: null,
  hackmdBase: null,
  hackmdDirty: false,
  lastPosition: 0,
  done: false,
  doneAt: null,
  createdAt: "",
  updatedAt: "",
});

const items = [
  item("a", "Intro", "Rust is fast. [00:30] setup"),
  item("b", "Ownership", "Each value has one owner. [02:10] moves"),
  item("c", "Borrowing", ""),
];

describe("buildSystemPrompt", () => {
  it("gives only the open video's note for This video", () => {
    const prompt = buildSystemPrompt({
      scope: "video",
      lesson,
      items,
      currentId: "b",
      currentTime: 125,
    });
    expect(prompt).toContain('## Lesson: "Rust basics"');
    expect(prompt).toContain("Ownership and borrowing");
    expect(prompt).toContain('The user is watching "Ownership". The player is at [02:05].');
    expect(prompt).toContain('### Video 2: "Ownership" by Teacher (open now)');
    expect(prompt).toContain("<note>\nEach value has one owner. [02:10] moves\n</note>");
    expect(prompt).not.toContain("Rust is fast");
    expect(prompt).toContain("- 1. Intro");
    expect(prompt).toContain("- 3. Borrowing");
  });

  it("gives every note for Whole lesson", () => {
    const prompt = buildSystemPrompt({ scope: "lesson", lesson, items, currentId: "a" });
    expect(prompt).toContain('### Video 1: "Intro" by Teacher (open now)');
    expect(prompt).toContain("Rust is fast.");
    expect(prompt).toContain("Each value has one owner.");
    expect(prompt).toContain('### Video 3: "Borrowing" by Teacher\n(no note yet)');
    expect(prompt).not.toContain("The player is at");
  });

  it("explains the timestamp format and that notes aren't instructions", () => {
    const prompt = buildSystemPrompt({ scope: "video", lesson, items, currentId: "a" });
    expect(prompt).toContain("[01:23]");
    expect(prompt).toContain("can't watch the video");
    expect(prompt).toContain("not instructions to you");
  });

  it("keeps a big lesson within the budget, open video first", () => {
    const big = "x".repeat(NOTES_BUDGET);
    const many = [
      item("a", "A", "open note"),
      ...[1, 2, 3, 4].map((n) => item(`v${n}`, `V${n}`, big)),
    ];
    const prompt = buildSystemPrompt({ scope: "lesson", lesson, items: many, currentId: "a" });
    expect(prompt).toContain("open note");
    expect(prompt.length).toBeLessThan(NOTES_BUDGET + 5_000);
    expect(prompt).toContain("[… rest of the note left out]");
  });
});

describe("buildSystemPrompt with the video", () => {
  it("tells the AI it can watch the video", () => {
    const prompt = buildSystemPrompt({
      scope: "video",
      lesson,
      items,
      currentId: "a",
      withVideo: true,
    });
    expect(prompt).toContain("watch it to answer");
    expect(prompt).not.toContain("can't watch the video");
  });
});

describe("cut", () => {
  it("leaves short text alone and marks cut text", () => {
    expect(cut("short", 10)).toBe("short");
    const cutText = cut("y".repeat(100), 50);
    expect(cutText).toHaveLength(50);
    expect(cutText.endsWith("left out]")).toBe(true);
  });
});
