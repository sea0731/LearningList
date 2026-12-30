import { invoke } from "@tauri-apps/api/core";

export interface McpServerInfo {
  /** Full path of learninglist-mcp.exe */
  path: string;
  /** False in a dev build without the server */
  installed: boolean;
}

/** The MCP server installed with the app (Rust `mcp.rs`). Tests replace this module. */
export const mcpCommands = {
  info: () => invoke<McpServerInfo>("mcp_server_info"),
};
