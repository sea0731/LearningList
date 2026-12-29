import { describe, expect, it } from "vitest";
import { describeHackmdError } from "./hackmdErrors";

describe("describeHackmdError", () => {
  it("explains each kind", () => {
    expect(describeHackmdError({ kind: "invalidToken", message: "Unauthorized" })).toBe(
      "HackMD didn't accept the token (wrong or revoked): Unauthorized",
    );
    expect(describeHackmdError({ kind: "offline", message: "x" })).toContain("Are you online");
    expect(describeHackmdError({ kind: "noToken" })).toContain("Settings → HackMD");
    expect(describeHackmdError(new Error("boom"))).toBe("Error: boom");
  });
});
