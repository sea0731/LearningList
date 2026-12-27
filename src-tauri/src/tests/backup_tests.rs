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
