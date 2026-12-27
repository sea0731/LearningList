import type { Data } from "@/app/DataProvider";
import { backupCommands, type BackupCommands } from "@/lib/backup";

/** Automatic backups kept in the folder (older ones are deleted; manual ones never). */
export const AUTO_BACKUPS_KEPT = 7;

const pad = (n: number) => String(n).padStart(2, "0");

/** `learninglist-20261226-101500.db`, or `learninglist-auto-…` for automatic backups (local time). */
export function backupFileName(date: Date, automatic: boolean): string {
  const stamp =
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `learninglist-${automatic ? "auto-" : ""}${stamp}.db`;
}

/** The chosen backup folder, or the default one. */
export async function backupFolder(data: Data, commands: BackupCommands = backupCommands) {
  return (await data.settings.get("backupFolder")) ?? (await commands.defaultFolder());
}

/**
 * Writes a backup into the backup folder and returns its path. Uses `VACUUM INTO`, which makes
 * a consistent copy even while the database is in use.
 */
export async function backUpNow(
  data: Data,
  { automatic = false, date = new Date(), commands = backupCommands } = {},
): Promise<string> {
  const folder = await backupFolder(data, commands);
  const path = await commands.prepare(folder, backupFileName(date, automatic));
  await data.db.execute("VACUUM INTO $1", [path]);
  if (automatic) {
    await commands.prune(folder, AUTO_BACKUPS_KEPT);
    await data.settings.set("lastAutoBackupAt", date.toISOString());
  }
  return path;
}

function sameLocalDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Called when the app starts: makes an automatic backup unless one was made today or there's
 * nothing to back up yet. Returns the path, or null if none was made.
 */
export async function autoBackupIfDue(
  data: Data,
  { date = new Date(), commands = backupCommands } = {},
): Promise<string | null> {
  const last = await data.settings.get("lastAutoBackupAt");
  if (last && sameLocalDay(new Date(last), date)) return null;
  const lessons = await data.db.select<{ n: number }>("SELECT COUNT(*) AS n FROM lessons");
  if (Number(lessons[0]?.n ?? 0) === 0) return null;
  return backUpNow(data, { automatic: true, date, commands });
}
