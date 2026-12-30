import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { McpRequest } from "@/features/mcp/handleMcpRequest";

export interface McpServerInfo {
  /** Full path of learninglist-mcp.exe */
  path: string;
  /** False in a dev build without the server */
  installed: boolean;
}

/** The MCP server installed with the app (Rust `mcp.rs`, `mcp_bridge.rs`). Tests replace this module. */
export const mcpCommands = {
  info: () => invoke<McpServerInfo>("mcp_server_info"),
  /** Changes asked by AI clients; returns the function that stops listening. */
  onRequest: (handler: (request: McpRequest) => void) =>
    listen<McpRequest>("mcp-request", (event) => handler(event.payload)),
  /** The answer to a change, sent back to the AI client. */
  reply: (id: number, ok: boolean, message: string) =>
    invoke<boolean>("mcp_reply", { id, ok, message }),
};
