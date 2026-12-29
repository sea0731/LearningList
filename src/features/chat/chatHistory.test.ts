import { describe, expect, it } from "vitest";
import { history, type ChatEntry } from "./chatHistory";

const entry = (role: ChatEntry["role"], text: string, error?: string): ChatEntry => ({
  id: `${role}-${text}`,
  role,
  text,
  error,
});

describe("history", () => {
  it("keeps questions that got an answer, in order", () => {
    expect(
      history([
        entry("user", "Q1"),
        entry("assistant", "A1"),
        entry("user", "Q2"),
        entry("assistant", "", "daily limit"),
        entry("user", "Q3"),
        entry("assistant", "Part of A3", "blocked"),
      ]),
    ).toEqual([
      { role: "user", text: "Q1" },
      { role: "assistant", text: "A1" },
      { role: "user", text: "Q3" },
      { role: "assistant", text: "Part of A3" },
    ]);
  });

  it("is empty for a new chat", () => {
    expect(history([])).toEqual([]);
  });
});
