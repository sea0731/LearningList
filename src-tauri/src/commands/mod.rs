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
mod tests {
    use super::*;

    #[test]
    fn app_info_has_name_and_version() {
        let info = app_info();
        assert_eq!(info.name, "LearningList");
        assert_eq!(info.version, env!("CARGO_PKG_VERSION"));
    }

    #[test]
    fn app_info_serializes_for_the_ui() {
        let json = serde_json::to_value(app_info()).unwrap();
        assert_eq!(json["name"], "LearningList");
        assert!(json["version"].is_string());
    }
}
