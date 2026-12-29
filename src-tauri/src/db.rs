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
    vec![
        Migration {
            version: 1,
            description: "init",
            sql: include_str!("../migrations/0001_init.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "hackmd_sync",
            sql: include_str!("../migrations/0002_hackmd_sync.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "lesson_playlist",
            sql: include_str!("../migrations/0003_lesson_playlist.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "watch_progress",
            sql: include_str!("../migrations/0004_watch_progress.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "search",
            sql: include_str!("../migrations/0005_search.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 6,
            description: "study_log",
            sql: include_str!("../migrations/0006_study_log.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 7,
            description: "study_plans",
            sql: include_str!("../migrations/0007_study_plans.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 8,
            description: "lesson_schedules",
            sql: include_str!("../migrations/0008_lesson_schedules.sql"),
            kind: MigrationKind::Up,
        },
    ]
}

#[cfg(test)]
#[path = "tests/db_tests.rs"]
mod tests;
