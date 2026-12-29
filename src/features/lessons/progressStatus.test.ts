import { describe, expect, it } from "vitest";
import { percentDone, progressStatus } from "./progressStatus";

describe("lesson progress", () => {
  it("says where a lesson stands", () => {
    expect(progressStatus(0, 0)).toBe("empty");
    expect(progressStatus(0, 5)).toBe("notStarted");
    expect(progressStatus(2, 5)).toBe("inProgress");
    expect(progressStatus(5, 5)).toBe("done");
  });

  it("rounds the percentage", () => {
    expect(percentDone(1, 3)).toBe(33);
    expect(percentDone(2, 3)).toBe(67);
    expect(percentDone(0, 0)).toBe(0);
    expect(percentDone(4, 3)).toBe(100);
  });
});
