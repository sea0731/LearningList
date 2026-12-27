import { describe, expect, it } from "vitest";
import { timeAgo } from "./timeAgo";

const now = new Date("2026-12-26T12:00:00Z");

describe("timeAgo", () => {
  it.each([
    ["2026-12-26T11:59:30Z", "just now"],
    ["2026-12-26T11:55:00Z", "5 minutes ago"],
    ["2026-12-26T09:00:00Z", "3 hours ago"],
    ["2026-12-25T12:00:00Z", "yesterday"],
    ["2026-12-05T12:00:00Z", "3 weeks ago"],
    ["2025-12-01T12:00:00Z", "last year"],
  ])("%s → %s", (iso, expected) => {
    expect(timeAgo(iso, now)).toBe(expected);
  });
});
