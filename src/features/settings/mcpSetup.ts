/** Name of the server in the AI clients' settings. */
export const MCP_NAME = "learninglist";

/** The command that adds the server to Claude Code, for every project (`--scope user`). */
export function claudeCodeCommand(serverPath: string): string {
  return `claude mcp add ${MCP_NAME} --scope user -- "${serverPath}"`;
}

/** The part of Claude Desktop's `claude_desktop_config.json` that adds the server. */
export function claudeDesktopConfig(serverPath: string): string {
  return JSON.stringify({ mcpServers: { [MCP_NAME]: { command: serverPath } } }, null, 2);
}
