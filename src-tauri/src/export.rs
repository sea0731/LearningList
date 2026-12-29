//! Writes a lesson exported as Markdown to the file the user chose in the save dialog.
//!
//! Only `.md` files: the page can't use this to write anything else on the disk.

use std::path::Path;

/// Writes `text` (UTF-8) to `path`, which must end in `.md`.
pub fn write_markdown(path: &Path, text: &str) -> Result<(), String> {
    let is_md = path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("md"));
    if !is_md || !path.is_absolute() {
        return Err("Only a Markdown file (.md) can be saved here.".into());
    }
    std::fs::write(path, text).map_err(|e| format!("Couldn't save {}: {e}", path.display()))
}

#[tauri::command]
pub fn export_save_markdown(path: String, text: String) -> Result<(), String> {
    write_markdown(Path::new(&path), &text)
}

#[cfg(test)]
#[path = "tests/export_tests.rs"]
mod tests;
