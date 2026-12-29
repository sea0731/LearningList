import { invoke } from "@tauri-apps/api/core";

/** Writes exported files (Rust `export.rs`). Tests replace this module. */
export const exportFile = {
  /** Saves `text` to `path`, which must be a `.md` file the user chose. */
  saveMarkdown: (path: string, text: string) =>
    invoke<void>("export_save_markdown", { path, text }),
};
