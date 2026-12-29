import { describe, expect, it } from "vitest";
import type { LessonItem } from "@/data/lessonItems";
import type { Lesson } from "@/data/lessons";
import { demoteHeadings, exportFileName, lessonMarkdown } from "./exportMarkdown";
import { noteTemplate } from "./videos";

const lesson = { title: "Rust basics", description: "The Book, ch. 1-6" } as Lesson;
const item = (id: string, title: string, note: string, channel = "") =>
  ({ youtubeVideoId: id, videoTitle: title, channel, noteMarkdown: note }) as LessonItem;

describe("demoteHeadings", () => {
  it("moves headings down, but not in code blocks or past ######", () => {
    expect(demoteHeadings("# A\n## B\n#not a heading\n```\n# code\n```\n##### E", 2)).toBe(
      "### A\n#### B\n#not a heading\n```\n# code\n```\n###### E",
    );
  });
});

describe("lessonMarkdown", () => {
  it("has the lesson, then every video in order with its link and note", () => {
    const md = lessonMarkdown(lesson, [
      item("aaaaaaaaaaa", "Ownership", "# Ownership\n\n## Summary\nMoves.", "Teacher"),
      item("bbbbbbbbbbb", "Borrowing", ""),
    ]);
    expect(md).toBe(
      [
        "# Rust basics",
        "",
        "The Book, ch. 1-6",
        "",
        "2 videos",
        "",
        "---",
        "",
        "## 1. Ownership",
        "",
        "https://www.youtube.com/watch?v=aaaaaaaaaaa · Teacher",
        "",
        "#### Summary",
        "Moves.",
        "",
        "---",
        "",
        "## 2. Borrowing",
        "",
        "https://www.youtube.com/watch?v=bbbbbbbbbbb",
        "",
      ].join("\n"),
    );
  });

  it("keeps the template's sections under the video", () => {
    const md = lessonMarkdown({ ...lesson, description: "" }, [
      item("aaaaaaaaaaa", "Intro", noteTemplate("Intro", "aaaaaaaaaaa")),
    ]);
    expect(md).toContain("## 1. Intro\n");
    expect(md).not.toContain("# Intro\n");
    expect(md).toContain("#### Key points");
  });
});

describe("exportFileName", () => {
  it("makes a Windows file name from the title", () => {
    expect(exportFileName("Rust: ch. 1/2?")).toBe("Rust- ch. 1-2-.md");
    expect(exportFileName("所有權 ")).toBe("所有權.md");
    expect(exportFileName(" ... ")).toBe("lesson.md");
  });
});
