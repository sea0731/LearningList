import type { Db } from "./db";

/** Keys of the small app settings stored in the database. Secrets never go here. */
export type SettingKey =
  | "backupFolder"
  | "lastAutoBackupAt"
  /** Share of the watch page's width for the video, e.g. "0.5". */
  | "watchSplit"
  /** The Gemini model for the assistant, e.g. "gemini-2.5-flash". */
  | "aiModel"
  /** Set once older notes were added to the study log (Step 23). */
  | "studyLogNotesFilled"
  /** "on": AI clients may add to notes, add videos and mark them done (Step 29). */
  | "mcpWrites";

export function settingsRepo(db: Db) {
  return {
    async get(key: SettingKey): Promise<string | null> {
      const rows = await db.select<{ value: string }>(`SELECT value FROM settings WHERE key = $1`, [
        key,
      ]);
      return rows[0]?.value ?? null;
    },

    async set(key: SettingKey, value: string): Promise<void> {
      await db.execute(
        `INSERT INTO settings (key, value) VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
        [key, value],
      );
    },

    async remove(key: SettingKey): Promise<void> {
      await db.execute(`DELETE FROM settings WHERE key = $1`, [key]);
    },
  };
}

export type SettingsRepo = ReturnType<typeof settingsRepo>;
