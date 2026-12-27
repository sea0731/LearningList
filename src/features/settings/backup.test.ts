import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Data } from "@/app/DataProvider";
import { lessonsRepo } from "@/data/lessons";
import { lessonItemsRepo } from "@/data/lessonItems";
import { settingsRepo } from "@/data/settings";
import type { BackupCommands } from "@/lib/backup";
import { createMemoryDb } from "@/test/memoryDb";
import { autoBackupIfDue, backUpNow, backupFileName } from "./backup";

let dir: string;
let data: Data;
let commands: BackupCommands;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ll-backup-"));
  const db = createMemoryDb();
  data = {
    db,
    lessons: lessonsRepo(db),
    items: lessonItemsRepo(db),
    settings: settingsRepo(db),
  };
  // Fake Rust side: paths in the temp folder
  commands = {
    defaultFolder: vi.fn().mockResolvedValue(dir),
    prepare: vi.fn(async (folder: string, name: string) => {
      mkdirSync(folder, { recursive: true }); // like the Rust side
      return join(folder, name);
    }),
    list: vi.fn().mockResolvedValue([]),
    prune: vi.fn().mockResolvedValue([]),
    stageRestore: vi.fn(),
    restart: vi.fn(),
  };
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("backupFileName", () => {
  it("uses the local date and time", () => {
    const d = new Date(2026, 11, 6, 9, 5, 3);
    expect(backupFileName(d, false)).toBe("learninglist-20261206-090503.db");
    expect(backupFileName(d, true)).toBe("learninglist-auto-20261206-090503.db");
  });
});

describe("backUpNow", () => {
  it("writes a database file that contains the data", async () => {
    await data.lessons.create({ title: "Rust" });

    const path = await backUpNow(data, { commands });

    expect(existsSync(path)).toBe(true);
    const copy = new DatabaseSync(path, { readOnly: true });
    expect(
      copy
        .prepare("SELECT title FROM lessons")
        .all()
        .map((r) => r.title),
    ).toEqual(["Rust"]);
    copy.close();
    expect(commands.prune).not.toHaveBeenCalled();
  });

  it("uses the chosen folder", async () => {
    const chosen = join(dir, "chosen");
    await data.settings.set("backupFolder", chosen);
    await backUpNow(data, { commands });
    expect(commands.prepare).toHaveBeenCalledWith(chosen, expect.any(String));
  });
});

describe("autoBackupIfDue", () => {
  const day1 = new Date(2026, 11, 26, 9, 0, 0);
  const laterDay1 = new Date(2026, 11, 26, 18, 0, 0);
  const day2 = new Date(2026, 11, 27, 8, 0, 0);

  it("does nothing while there are no lessons", async () => {
    expect(await autoBackupIfDue(data, { date: day1, commands })).toBeNull();
    expect(readdirSync(dir)).toEqual([]);
  });

  it("backs up at most once a day and prunes old automatic backups", async () => {
    await data.lessons.create({ title: "L" });

    const first = await autoBackupIfDue(data, { date: day1, commands });
    expect(first).toMatch(/learninglist-auto-20261226-090000\.db$/);
    expect(commands.prune).toHaveBeenCalledWith(dir, 7);

    expect(await autoBackupIfDue(data, { date: laterDay1, commands })).toBeNull();

    const next = await autoBackupIfDue(data, { date: day2, commands });
    expect(next).toMatch(/learninglist-auto-20261227-080000\.db$/);
    expect(readdirSync(dir)).toHaveLength(2);
  });
});
