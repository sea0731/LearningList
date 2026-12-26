import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Db } from "@/data/db";

/** The real migration files, in order (the same ones the app runs). */
const migrationFiles = import.meta.glob<string>("/src-tauri/migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});

export const MIGRATIONS = Object.keys(migrationFiles)
  .sort()
  .map((path) => migrationFiles[path]);

/** SQLite understands `?1` but not `$1` as a numbered parameter, so translate. */
function toNumbered(sql: string) {
  return sql.replace(/\$(\d+)/g, "?$1");
}

function toInput(params: unknown[]): SQLInputValue[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === "boolean") return p ? 1 : 0;
    return p as SQLInputValue;
  });
}

/** A fresh in-memory database with all migrations applied, for tests. */
export function createMemoryDb(): Db & { raw: DatabaseSync } {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON;"); // the app's driver (sqlx) turns this on too
  for (const sql of MIGRATIONS) raw.exec(sql);

  return {
    raw,
    async execute(sql, params = []) {
      const result = raw.prepare(toNumbered(sql)).run(...toInput(params));
      return { rowsAffected: Number(result.changes) };
    },
    async select<T>(sql: string, params: unknown[] = []) {
      // Plain objects, like the plugin returns
      return raw
        .prepare(toNumbered(sql))
        .all(...toInput(params))
        .map((row) => ({ ...row }) as T);
    },
  };
}
