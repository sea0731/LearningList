import { open } from "@tauri-apps/plugin-dialog";

/** Windows file dialogs. Tests replace this module. */
export const dialogs = {
  /** Lets the user choose a folder; null if cancelled. */
  async pickFolder(title: string): Promise<string | null> {
    const result = await open({ directory: true, multiple: false, title });
    return typeof result === "string" ? result : null;
  },

  /** Lets the user choose a backup file; null if cancelled. */
  async pickBackupFile(defaultPath?: string): Promise<string | null> {
    const result = await open({
      multiple: false,
      title: "Choose a LearningList backup",
      defaultPath,
      filters: [{ name: "LearningList backup", extensions: ["db"] }],
    });
    return typeof result === "string" ? result : null;
  },
};
