/**
 * The few things the repositories need from a database. In the app it's Tauri's SQL plugin
 * (`tauriDb.ts`); in tests it's an in-memory SQLite (`src/test/memoryDb.ts`).
 *
 * Parameters are written `$1`, `$2`, … in the SQL.
 *
 * Rule: every write is ONE statement. The plugin uses a pool of connections, so a transaction
 * spread over several calls could run on different connections.
 */
export interface Db {
  execute(sql: string, params?: unknown[]): Promise<{ rowsAffected: number }>;
  select<T>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Closes the connections (before a restore). */
  close?(): Promise<void>;
}

/** A new random id. */
export function newId(): string {
  return crypto.randomUUID();
}

/** The current time as stored in the database (ISO 8601, UTC). */
export function now(): string {
  return new Date().toISOString();
}
