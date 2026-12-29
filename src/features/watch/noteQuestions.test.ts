import { describe, expect, it } from "vitest";
import { addToQuestions, questionBlock } from "./noteQuestions";

const block = questionBlock("What is\nownership?", "Each value has **one** owner.\n");

describe("addToQuestions", () => {
  it("starts a Questions section at the end", () => {
    expect(addToQuestions("# Rust\n\nMy note.\n", block)).toBe(
      "# Rust\n\nMy note.\n\n## Questions\n\n**Q: What is ownership?**\n\nEach value has **one** owner.\n",
    );
  });

  it("works on an empty note", () => {
    expect(addToQuestions("", "B")).toBe("## Questions\n\nB\n");
  });

  it("adds to the end of an existing section, before the next heading", () => {
    const note = "Intro\n\n## Questions\n\nOld answer\n\n## Later\n\nText\n";
    expect(addToQuestions(note, "New")).toBe(
      "Intro\n\n## Questions\n\nOld answer\n\nNew\n\n## Later\n\nText\n",
    );
  });

  it("keeps ### headings inside the section and ignores headings in code", () => {
    const note = "## Questions\n\n### Sub\n\n```md\n## Not a heading\n```\n";
    expect(addToQuestions(note, "New")).toBe(
      "## Questions\n\n### Sub\n\n```md\n## Not a heading\n```\n\nNew\n",
    );
  });
});
