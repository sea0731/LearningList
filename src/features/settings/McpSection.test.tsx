import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { mcpCommands } from "@/lib/mcpCommands";
import { renderApp } from "@/test/renderApp";
import { claudeCodeCommand, claudeDesktopConfig } from "./mcpSetup";

const PATH = "C:\\Users\\me\\AppData\\Local\\LearningList\\learninglist-mcp.exe";

describe("MCP setup", () => {
  it("writes the setup for Claude Code and Claude Desktop", () => {
    expect(claudeCodeCommand(PATH)).toBe(
      'claude mcp add learninglist --scope user -- "C:\\Users\\me\\AppData\\Local\\LearningList\\learninglist-mcp.exe"',
    );
    expect(JSON.parse(claudeDesktopConfig(PATH))).toEqual({
      mcpServers: { learninglist: { command: PATH } },
    });
  });
});

describe("Settings → AI clients (MCP)", () => {
  it("shows the setup with Copy buttons and what is shared", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    renderApp("/settings");

    const code = await screen.findByRole("region", { name: "Claude Code" });
    expect(code).toHaveTextContent(claudeCodeCommand(PATH));
    expect(screen.getByText(/What is shared:/)).toBeInTheDocument();

    await user.click(within(code).getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith(claudeCodeCommand(PATH));

    const desktop = screen.getByRole("region", { name: "Claude Desktop" });
    await user.click(within(desktop).getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenLastCalledWith(claudeDesktopConfig(PATH));
  });

  it("says when the server isn't installed", async () => {
    vi.mocked(mcpCommands.info).mockResolvedValueOnce({
      path: "C:\\dev\\learninglist-mcp.exe",
      installed: false,
    });
    renderApp("/settings");
    expect(await screen.findByText(/isn't installed next to the app/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Claude Code" })).toBeNull();
  });
});
