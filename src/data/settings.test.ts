import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/test/memoryDb";
import { settingsRepo } from "./settings";

describe("settingsRepo", () => {
  it("stores, overwrites and removes a value", async () => {
    const settings = settingsRepo(createMemoryDb());
    expect(await settings.get("backupFolder")).toBeNull();

    await settings.set("backupFolder", "C:\\Backups");
    await settings.set("backupFolder", "D:\\Backups");
    expect(await settings.get("backupFolder")).toBe("D:\\Backups");

    await settings.remove("backupFolder");
    expect(await settings.get("backupFolder")).toBeNull();
  });
});
