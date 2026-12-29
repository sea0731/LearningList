import { describe, expect, it } from "vitest";
import { findTimestamps, formatTime, parseTimestamp, timestampText } from "./timestamps";

describe("timestamps", () => {
  it("writes times", () => {
    expect(formatTime(0)).toBe("00:00");
    expect(formatTime(83)).toBe("01:23");
    expect(formatTime(83.9)).toBe("01:23");
    expect(formatTime(3599)).toBe("59:59");
    expect(formatTime(3600)).toBe("1:00:00");
    expect(formatTime(3723)).toBe("1:02:03");
    expect(formatTime(36000 + 61)).toBe("10:01:01");
    expect(formatTime(-5)).toBe("00:00");
    expect(formatTime(NaN)).toBe("00:00");
    expect(timestampText(83)).toBe("[01:23]");
    expect(timestampText(4000)).toBe("[1:06:40]");
  });

  it("reads times", () => {
    expect(parseTimestamp("[00:00]")).toBe(0);
    expect(parseTimestamp("[01:23]")).toBe(83);
    expect(parseTimestamp("[1:23]")).toBe(83);
    expect(parseTimestamp("[75:00]")).toBe(4500);
    expect(parseTimestamp("[1:02:03]")).toBe(3723);
    expect(parseTimestamp("[01:02:03]")).toBe(3723);
    expect(parseTimestamp(" [10:00:00] ")).toBe(36000);
  });

  it("reads back what it writes", () => {
    for (const s of [0, 59, 60, 599, 3599, 3600, 3661, 7322, 35999]) {
      expect(parseTimestamp(timestampText(s))).toBe(s);
    }
  });

  it("leaves invalid text alone", () => {
    for (const text of [
      "[1:75]",
      "[1:60:00]",
      "[1:2]",
      "[123:00]",
      "[a:bc]",
      "[01:23",
      "01:23",
      "[01:23:45:67]",
      "[]",
      "[01:23](https://example.com)",
    ]) {
      expect(findTimestamps(text), text).toEqual([]);
    }
  });

  it("finds every timestamp in a note", () => {
    const note = "- [00:00] intro\n- [12:34] ownership [bad:time] and [1:02:03]\n[1:99] no";
    expect(findTimestamps(note)).toEqual([
      { start: 2, end: 9, seconds: 0 },
      { start: 18, end: 25, seconds: 754 },
      { start: 51, end: 60, seconds: 3723 },
    ]);
    expect(note.slice(51, 60)).toBe("[1:02:03]");
  });
});
