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
mod tests {
    use super::*;

    fn sqlite_file(path: &Path, content: &str) {
        let mut bytes = SQLITE_HEADER.to_vec();
        bytes.extend_from_slice(content.as_bytes());
        fs::write(path, bytes).unwrap();
    }

    #[test]
    fn prepare_accepts_backup_names_and_creates_the_folder() {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().join("new").join("backups");
        let path = prepare(&folder, "learninglist-20261226-101500.db").unwrap();
        assert!(folder.is_dir());
        assert_eq!(path, folder.join("learninglist-20261226-101500.db"));
    }

    #[test]
    fn prepare_refuses_other_names_and_existing_files() {
        let dir = tempfile::tempdir().unwrap();
        for bad in [
            "other.db",
            "learninglist-x.txt",
            "learninglist-..\\evil.db",
            "learninglist-a/b.db",
            "learninglist-it's.db",
        ] {
            assert!(prepare(dir.path(), bad).is_err(), "{bad} should be refused");
        }
        fs::write(dir.path().join("learninglist-1.db"), "x").unwrap();
        assert!(prepare(dir.path(), "learninglist-1.db").is_err());
    }

    #[test]
    fn lists_backups_newest_first_and_ignores_other_files() {
        let dir = tempfile::tempdir().unwrap();
        for name in [
            "learninglist-20261201-090000.db",
            "learninglist-auto-20261226-080000.db",
            "learninglist-20261224-120000.db",
            "notes.txt",
            "learninglist.db",
        ] {
            fs::write(dir.path().join(name), "x").unwrap();
        }
        let names: Vec<_> = list(dir.path())
            .unwrap()
            .into_iter()
            .map(|f| (f.name, f.automatic))
            .collect();
        assert_eq!(
            names,
            vec![
                ("learninglist-auto-20261226-080000.db".to_string(), true),
                ("learninglist-20261224-120000.db".to_string(), false),
                ("learninglist-20261201-090000.db".to_string(), false),
            ]
        );
    }

    #[test]
    fn missing_folder_lists_nothing() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(list(&dir.path().join("nope")).unwrap(), vec![]);
    }

    #[test]
    fn prune_keeps_the_newest_automatic_backups_and_all_manual_ones() {
        let dir = tempfile::tempdir().unwrap();
        for day in 1..=9 {
            fs::write(
                dir.path()
                    .join(format!("learninglist-auto-202612{day:02}-080000.db")),
                "x",
            )
            .unwrap();
        }
        fs::write(dir.path().join("learninglist-20261101-080000.db"), "x").unwrap();

        let removed = prune(dir.path(), 7).unwrap();

        assert_eq!(
            removed,
            vec![
                "learninglist-auto-20261202-080000.db",
                "learninglist-auto-20261201-080000.db"
            ]
        );
        let left = list(dir.path()).unwrap();
        assert_eq!(left.iter().filter(|f| f.automatic).count(), 7);
        assert!(
            left.iter()
                .any(|f| f.name == "learninglist-20261101-080000.db")
        );
    }

    #[test]
    fn stage_restore_refuses_files_that_are_not_sqlite() {
        let dir = tempfile::tempdir().unwrap();
        let fake = dir.path().join("learninglist-1.db");
        fs::write(&fake, "hello").unwrap();
        assert!(stage_restore(&fake, dir.path()).is_err());
        assert!(!dir.path().join("learninglist.db.restore").exists());
    }

    #[test]
    fn restore_swaps_the_database_and_keeps_the_old_one() {
        let dir = tempfile::tempdir().unwrap();
        let config = dir.path();
        sqlite_file(&config.join("learninglist.db"), "current");
        fs::write(config.join("learninglist.db-wal"), "wal").unwrap();
        let backup = dir.path().join("learninglist-20261225-100000.db");
        sqlite_file(&backup, "backup");

        assert!(!apply_restore_in(config).unwrap(), "nothing staged yet");
        stage_restore(&backup, config).unwrap();
        assert!(apply_restore_in(config).unwrap());

        let now = fs::read(config.join("learninglist.db")).unwrap();
        assert!(now.ends_with(b"backup"));
        let old = fs::read(config.join("learninglist.db.before-restore")).unwrap();
        assert!(old.ends_with(b"current"));
        assert!(config.join("learninglist.db.before-restore-wal").exists());
        assert!(!config.join("learninglist.db-wal").exists());
        assert!(!config.join("learninglist.db.restore").exists());
    }
}
