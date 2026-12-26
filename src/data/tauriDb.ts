import Database from "@tauri-apps/plugin-sql";
import type { Db } from "./db";

/** Must match `DB_URL` in `src-tauri/src/db.rs`. */
const DB_URL = "sqlite:learninglist.db";

/** Opens the app's database. The plugin runs pending migrations first. */
export async function openTauriDb(): Promise<Db> {
  const db = await Database.load(DB_URL);
  return {
    async execute(sql, params = []) {
      const result = await db.execute(sql, params);
      return { rowsAffected: result.rowsAffected };
    },
    select(sql, params = []) {
      return db.select(sql, params);
    },
    async close() {
      await db.close();
    },
  };
}
