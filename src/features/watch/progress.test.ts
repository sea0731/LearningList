import { describe, expect, it } from "vitest";
import { nearTheEnd, positionToKeep, resumeAt } from "./progress";

describe("watch progress", () => {
  it("continues where the video was left, unless it was just started", () => {
    expect(resumeAt(0)).toBe(0);
    expect(resumeAt(4.9)).toBe(0);
    expect(resumeAt(125.7)).toBe(125);
  });

  it("counts the last 5% as the end", () => {
    expect(nearTheEnd(94, 100)).toBe(false);
    expect(nearTheEnd(95, 100)).toBe(true);
    expect(nearTheEnd(10, 0)).toBe(false);
  });

  it("keeps the position, or the start after the end", () => {
    expect(positionToKeep(42, 100)).toBe(42);
    expect(positionToKeep(99, 100)).toBe(0);
    expect(positionToKeep(-1, 0)).toBe(0);
  });
});
