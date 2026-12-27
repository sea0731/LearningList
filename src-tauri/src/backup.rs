//! Backups of the database.
//!
//! - The UI writes a backup with SQLite's `VACUUM INTO '<path>'` (a consistent copy, even while
//!   the database is in use). Rust only picks the path, lists the files and deletes old ones.
//! - Restoring can't replace a database that is open, so it happens in two parts:
//!   [`backup_stage_restore`] checks the file, copies it next to the database as
//!   `learninglist.db.restore`; then the UI closes the database and calls [`backup_restart`]. On
//!   the next start [`apply_pending_restore`] swaps it in before the database is opened. The old
//!   database is kept as `learninglist.db.before-restore`.
//!
//! File names: `learninglist-YYYYMMDD-HHMMSS.db` (Back up now) and
//! `learninglist-auto-YYYYMMDD-HHMMSS.db` (automatic). Only automatic ones are deleted.

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::db::DB_FILE;

const PREFIX: &str = "learninglist-";
const AUTO_PREFIX: &str = "learninglist-auto-";
const RESTORE_SUFFIX: &str = ".restore";
const BEFORE_RESTORE_SUFFIX: &str = ".before-restore";
const SQLITE_HEADER: &[u8; 16] = b"SQLite format 3\0";

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupFile {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub automatic: bool,
}

fn config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_config_dir().map_err(|e| e.to_string())
}

/// `<config dir>\backups`, used when no folder was chosen.
#[tauri::command]
pub fn backup_default_folder(app: AppHandle) -> Result<String, String> {
    Ok(config_dir(&app)?
        .join("backups")
        .to_string_lossy()
        .into_owned())
}

/// Creates the folder if needed and returns the full path for a new backup file.
#[tauri::command]
pub fn backup_prepare(folder: String, file_name: String) -> Result<String, String> {
    prepare(Path::new(&folder), &file_name).map(|p| p.to_string_lossy().into_owned())
}

/// Backups in the folder, newest first.
#[tauri::command]
pub fn backup_list(folder: String) -> Result<Vec<BackupFile>, String> {
    list(Path::new(&folder))
}

/// Deletes automatic backups beyond the newest `keep`. Returns the deleted names.
#[tauri::command]
pub fn backup_prune(folder: String, keep: usize) -> Result<Vec<String>, String> {
    prune(Path::new(&folder), keep)
}

/// Checks the file and puts a copy aside for the next start. The database can stay open.
#[tauri::command]
pub fn backup_stage_restore(app: AppHandle, path: String) -> Result<(), String> {
    stage_restore(Path::new(&path), &config_dir(&app)?)
}

/// Restarts the app, so a staged backup is swapped in.
#[tauri::command]
pub fn backup_restart(app: AppHandle) {
    app.restart();
}

/// Called at startup, before the database is opened.
pub fn apply_pending_restore(app: &AppHandle) -> Result<bool, String> {
    apply_restore_in(&config_dir(app)?)
}

fn prepare(folder: &Path, file_name: &str) -> Result<PathBuf, String> {
    let valid = file_name.starts_with(PREFIX)
        && file_name.ends_with(".db")
        && !file_name.contains(['/', '\\', ':', '\''])
        && !file_name.contains("..");
    if !valid {
        return Err(format!("not a backup file name: {file_name}"));
    }
    fs::create_dir_all(folder).map_err(|e| format!("can't create {}: {e}", folder.display()))?;
    let path = folder.join(file_name);
    if path.exists() {
        return Err(format!("{} already exists", path.display()));
    }
    Ok(path)
}

fn list(folder: &Path) -> Result<Vec<BackupFile>, String> {
    if !folder.exists() {
        return Ok(vec![]);
    }
    let entries =
        fs::read_dir(folder).map_err(|e| format!("can't read {}: {e}", folder.display()))?;
    let mut files: Vec<BackupFile> = entries
        .filter_map(Result::ok)
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            if !(name.starts_with(PREFIX) && name.ends_with(".db")) {
                return None;
            }
            let meta = entry.metadata().ok()?;
            meta.is_file().then(|| BackupFile {
                automatic: name.starts_with(AUTO_PREFIX),
                path: entry.path().to_string_lossy().into_owned(),
                size_bytes: meta.len(),
                name,
            })
        })
        .collect();
    // Names end with the time, so sort by that part, newest first
    files.sort_by(|a, b| stamp(&b.name).cmp(stamp(&a.name)));
    Ok(files)
}

/// `20261226-101500` from either kind of name.
fn stamp(name: &str) -> &str {
    name.trim_start_matches(AUTO_PREFIX)
        .trim_start_matches(PREFIX)
}

fn prune(folder: &Path, keep: usize) -> Result<Vec<String>, String> {
    let mut removed = vec![];
    for file in list(folder)?.into_iter().filter(|f| f.automatic).skip(keep) {
        fs::remove_file(&file.path).map_err(|e| format!("can't delete {}: {e}", file.name))?;
        removed.push(file.name);
    }
    Ok(removed)
}

fn is_sqlite_file(path: &Path) -> Result<bool, String> {
    let mut header = [0u8; 16];
    let mut file =
        fs::File::open(path).map_err(|e| format!("can't open {}: {e}", path.display()))?;
    Ok(file.read_exact(&mut header).is_ok() && &header == SQLITE_HEADER)
}

fn stage_restore(backup: &Path, config_dir: &Path) -> Result<(), String> {
    if !is_sqlite_file(backup)? {
        return Err(format!("{} is not a LearningList backup", backup.display()));
    }
    let staged = config_dir.join(format!("{DB_FILE}{RESTORE_SUFFIX}"));
    fs::copy(backup, &staged).map_err(|e| format!("can't copy the backup: {e}"))?;
    Ok(())
}

/// Right after a restart the old process may still hold the database open for a moment, and
/// Windows can't rename an open file, so try for up to 5 seconds.
fn rename_with_retries(from: &Path, to: &Path) -> std::io::Result<()> {
    let mut tries = 0;
    loop {
        match fs::rename(from, to) {
            Err(_) if tries < 20 => {
                tries += 1;
                std::thread::sleep(std::time::Duration::from_millis(250));
            }
            result => return result,
        }
    }
}

/// Swaps a staged backup in. Returns whether one was applied.
fn apply_restore_in(config_dir: &Path) -> Result<bool, String> {
    let db = config_dir.join(DB_FILE);
    let staged = config_dir.join(format!("{DB_FILE}{RESTORE_SUFFIX}"));
    if !staged.exists() {
        return Ok(false);
    }
    let move_file = |from: &Path, to: &Path| -> Result<(), String> {
        if to.exists() {
            fs::remove_file(to).map_err(|e| format!("can't delete {}: {e}", to.display()))?;
        }
        if from.exists() {
            rename_with_retries(from, to)
                .map_err(|e| format!("can't move {}: {e}", from.display()))?;
        }
        Ok(())
    };
    // Keep the old database together with its WAL files, so it can still be opened
    for suffix in ["", "-wal", "-shm"] {
        move_file(
            &config_dir.join(format!("{DB_FILE}{suffix}")),
            &config_dir.join(format!("{DB_FILE}{BEFORE_RESTORE_SUFFIX}{suffix}")),
        )?;
    }
    rename_with_retries(&staged, &db).map_err(|e| format!("can't put the backup in place: {e}"))?;
    Ok(true)
}

#[cfg(test)]
#[path = "tests/backup_tests.rs"]
mod tests;
