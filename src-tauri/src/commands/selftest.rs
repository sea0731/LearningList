//! Self-test mode: started with `LEARNINGLIST_SELFTEST_OUT=<file>`, the app runs the YouTube
//! player test, writes the result to that file and exits. Without the variable these commands
//! do nothing.

use std::path::{Path, PathBuf};

use tauri::{AppHandle, State};

pub const ENV_VAR: &str = "LEARNINGLIST_SELFTEST_OUT";

/// Where to write the report, if self-test mode is on.
pub struct SelfTest {
    pub out: Option<PathBuf>,
}

impl SelfTest {
    pub fn from_env() -> Self {
        Self {
            out: std::env::var_os(ENV_VAR)
                .filter(|v| !v.is_empty())
                .map(PathBuf::from),
        }
    }
}

#[tauri::command]
pub fn selftest_mode(state: State<'_, SelfTest>) -> bool {
    state.out.is_some()
}

#[tauri::command]
pub fn selftest_report(
    app: AppHandle,
    state: State<'_, SelfTest>,
    report: serde_json::Value,
) -> Result<(), String> {
    let Some(out) = &state.out else {
        return Ok(());
    };
    write_report(out, &report)?;
    app.exit(0);
    Ok(())
}

fn write_report(out: &Path, report: &serde_json::Value) -> Result<(), String> {
    let text = serde_json::to_string_pretty(report).map_err(|e| e.to_string())?;
    std::fs::write(out, text).map_err(|e| format!("can't write {}: {e}", out.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_pretty_json() {
        let dir = std::env::temp_dir().join(format!("ll-selftest-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let out = dir.join("report.json");

        write_report(&out, &serde_json::json!({ "allPassed": true })).unwrap();

        let text = std::fs::read_to_string(&out).unwrap();
        assert!(text.contains("\"allPassed\": true"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn reports_a_folder_that_does_not_exist() {
        let out = std::env::temp_dir()
            .join("ll-no-such-dir-xyz")
            .join("r.json");
        let err = write_report(&out, &serde_json::json!({})).unwrap_err();
        assert!(err.contains("can't write"));
    }
}
