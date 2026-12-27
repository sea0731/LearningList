import { invoke } from "@tauri-apps/api/core";

/** A backup file, as listed by Rust (`src-tauri/src/backup.rs`). */
export interface BackupFile {
  name: string;
  path: string;
  sizeBytes: number;
  automatic: boolean;
}

/** Typed wrappers around the backup commands. Tests replace this whole module. */
export const backupCommands = {
  defaultFolder: () => invoke<string>("backup_default_folder"),
  prepare: (folder: string, fileName: string) =>
    invoke<string>("backup_prepare", { folder, fileName }),
  list: (folder: string) => invoke<BackupFile[]>("backup_list", { folder }),
  prune: (folder: string, keep: number) => invoke<string[]>("backup_prune", { folder, keep }),
  /** Checks the file and puts a copy aside; it's swapped in on the next start. */
  stageRestore: (path: string) => invoke<void>("backup_stage_restore", { path }),
  /** Restarts the app. */
  restart: () => invoke<void>("backup_restart"),
};

export type BackupCommands = typeof backupCommands;
