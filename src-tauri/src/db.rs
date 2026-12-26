//! The SQLite database: file name and migrations.
//!
//! The file lives in the app's config folder (`%APPDATA%\com.sea0731.learninglist\`). The SQL
//! plugin runs the migrations the first time the UI opens the database. Every file in
//! `src-tauri/migrations/` must be listed in [`migrations`]; a test checks that.

use tauri_plugin_sql::{Migration, MigrationKind};

/// Connection string the UI uses with `Database.load(...)`.
pub const DB_URL: &str = "sqlite:learninglist.db";

/// File name of the database inside the app's config folder (the part of [`DB_URL`] after `sqlite:`).
pub const DB_FILE: &str = "learninglist.db";

/// All migrations, oldest first. Add new ones at the end; never change an old one.
pub fn migrations() -> Vec<Migration> {
    vec![Migration {
        version: 1,
        description: "init",
        sql: include_str!("../migrations/0001_init.sql"),
        kind: MigrationKind::Up,
    }]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn db_file_matches_the_url() {
        assert_eq!(DB_URL.strip_prefix("sqlite:"), Some(DB_FILE));
    }

    #[test]
    fn every_migration_file_is_registered_in_order() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("migrations");
        let mut files: Vec<String> = std::fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .filter(|n| n.ends_with(".sql"))
            .collect();
        files.sort();

        let list = migrations();
        assert_eq!(files.len(), list.len(), "migration files vs. registered");
        for (i, (file, m)) in files.iter().zip(&list).enumerate() {
            let expected_version = i as i64 + 1;
            assert_eq!(m.version, expected_version);
            assert!(
                file.starts_with(&format!("{expected_version:04}_")),
                "{file} should start with {expected_version:04}_"
            );
        }
    }
}
