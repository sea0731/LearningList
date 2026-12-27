import { describe, expect, it } from "vitest";
import { clampSplit, neighbours, parseSplit, splitAt, SPLIT_DEFAULT } from "./split";

describe("split", () => {
  it("keeps the split between 20 % and 80 %", () => {
    expect(clampSplit(0.5)).toBe(0.5);
    expect(clampSplit(0.05)).toBe(0.2);
    expect(clampSplit(0.95)).toBe(0.8);
    expect(clampSplit(NaN)).toBe(SPLIT_DEFAULT);
  });

  it("reads the stored setting", () => {
    expect(parseSplit("0.35")).toBe(0.35);
    expect(parseSplit(null)).toBe(SPLIT_DEFAULT);
    expect(parseSplit("")).toBe(SPLIT_DEFAULT);
    expect(parseSplit("wide")).toBe(SPLIT_DEFAULT);
    expect(parseSplit("3")).toBe(0.8);
  });

  it("turns a pointer position into a split", () => {
    expect(splitAt(600, { left: 200, width: 1000 })).toBeCloseTo(0.4);
    expect(splitAt(0, { left: 200, width: 1000 })).toBe(0.2);
    expect(splitAt(600, { left: 0, width: 0 })).toBe(SPLIT_DEFAULT);
  });

  it("finds the previous and next item", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(neighbours(items, "a")).toEqual({ index: 0, previous: null, next: { id: "b" } });
    expect(neighbours(items, "b")).toEqual({ index: 1, previous: { id: "a" }, next: { id: "c" } });
    expect(neighbours(items, "c")).toEqual({ index: 2, previous: { id: "b" }, next: null });
    expect(neighbours(items, "x")).toEqual({ index: -1, previous: null, next: null });
  });
});
