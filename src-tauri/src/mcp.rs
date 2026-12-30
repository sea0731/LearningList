//! The MCP server (`mcp-server/`, Phase 10) is installed next to the app as a sidecar. The UI
//! shows where, so it can be added to AI clients.

use std::path::{Path, PathBuf};

use serde::Serialize;

/// File name of the MCP server next to the app's `.exe` (`bundle.externalBin` in tauri.conf.json).
pub const SERVER_FILE: &str = if cfg!(windows) {
    "learninglist-mcp.exe"
} else {
    "learninglist-mcp"
};

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct McpServerInfo {
    /// Full path of the server program
    pub path: String,
    /// Whether the file is there (not in a dev build without the sidecar)
    pub installed: bool,
}

/// Where the server is for an app running from `app_exe`.
pub fn server_path(app_exe: &Path) -> PathBuf {
    app_exe
        .parent()
        .map(|dir| dir.join(SERVER_FILE))
        .unwrap_or_else(|| PathBuf::from(SERVER_FILE))
}

/// Where the MCP server is, for the setup shown in Settings.
#[tauri::command]
pub fn mcp_server_info() -> Result<McpServerInfo, String> {
    let exe = std::env::current_exe().map_err(|e| format!("Can't find the app's folder: {e}"))?;
    let path = server_path(&exe);
    Ok(McpServerInfo {
        installed: path.is_file(),
        path: path.to_string_lossy().into_owned(),
    })
}

#[cfg(test)]
#[path = "tests/mcp_tests.rs"]
mod tests;
