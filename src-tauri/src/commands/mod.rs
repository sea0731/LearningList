//! Tauri commands: the only functions the UI can call on the Rust side.

pub mod selftest;

use serde::Serialize;

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct AppInfo {
    pub name: String,
    pub version: String,
}

/// Name and version of the app, from `Cargo.toml`.
#[tauri::command]
pub fn app_info() -> AppInfo {
    AppInfo {
        name: "LearningList".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
    }
}

#[cfg(test)]
#[path = "../tests/commands_tests.rs"]
mod tests;
