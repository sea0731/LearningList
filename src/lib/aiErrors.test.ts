import { describe, expect, it } from "vitest";
import type { ModelInfo } from "./aiCommands";
import { describeAiError, isAiError, sortModels } from "./aiErrors";

const m = (id: string): ModelInfo => ({
  id,
  displayName: id,
  inputTokenLimit: null,
  outputTokenLimit: null,
});

describe("AI errors", () => {
  it("explains each error", () => {
    expect(describeAiError({ kind: "noKey" })).toMatch(/Settings → AI assistant/);
    expect(
      describeAiError({ kind: "rateLimited", daily: true, retryAfterSecs: 30, message: "" }),
    ).toMatch(/daily limit .* midnight Pacific/);
    expect(
      describeAiError({ kind: "rateLimited", daily: false, retryAfterSecs: 12, message: "" }),
    ).toMatch(/in 12 s/);
    expect(describeAiError({ kind: "invalidKey", message: "API key not valid." })).toBe(
      "Gemini didn't accept the key: API key not valid.",
    );
    expect(describeAiError({ kind: "offline", message: "x" })).toMatch(/online/);
    expect(describeAiError("plain text")).toBe("plain text");
    expect(isAiError({ kind: "other", message: "m" })).toBe(true);
    expect(isAiError(new Error("x"))).toBe(false);
  });

  it("puts stable Flash models first", () => {
    const sorted = sortModels([
      m("gemini-3.1-pro"),
      m("gemini-3.5-flash-preview"),
      m("gemini-2.5-flash"),
      m("gemini-3.1-flash-image"),
      m("gemini-3.1-flash"),
      m("gemma-3-27b-it"),
    ]).map((x) => x.id);
    expect(sorted).toEqual([
      "gemini-3.1-flash",
      "gemini-2.5-flash",
      "gemma-3-27b-it",
      "gemini-3.1-pro",
      "gemini-3.5-flash-preview",
      "gemini-3.1-flash-image",
    ]);
  });
});
