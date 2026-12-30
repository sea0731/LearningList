import { useState, type ReactNode } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/app/DataProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { mcpCommands } from "@/lib/mcpCommands";
import { useAsync } from "@/lib/useAsync";
import { claudeCodeCommand, claudeDesktopConfig } from "./mcpSetup";

/** How to let AI clients on this PC read the lessons: the MCP server's setup, ready to copy. */
export function McpSection() {
  const { data: info, error } = useAsync(() => mcpCommands.info(), []);
  const { settings } = useData();
  const writes = useAsync(async () => (await settings.get("mcpWrites")) === "on", [settings]);

  async function setWrites(on: boolean) {
    try {
      await settings.set("mcpWrites", on ? "on" : "off");
      toast.success(on ? "AI clients may now make changes" : "AI clients can only read now");
    } catch (e) {
      toast.error(`Couldn't save: ${String(e)}`);
    }
    writes.reload();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>AI clients (MCP)</CardTitle>
        <CardDescription>
          Let Claude Code, Claude Desktop or another MCP client read your lessons, notes and study
          log, e.g. “quiz me on what I studied this week”. The client starts LearningList’s MCP
          server itself. Reading works also while the app is closed.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <strong>What is shared:</strong> whatever the client reads (lesson and video titles,
          notes, your study times) goes to the AI service behind it, e.g. Anthropic for Claude. Your
          API keys and tokens are never shared.
        </p>

        <div className="flex flex-col gap-1">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="size-4"
              checked={writes.data ?? false}
              disabled={writes.data === undefined}
              onChange={(e) => void setWrites(e.target.checked)}
            />
            Allow AI clients to make changes
          </label>
          <p className="text-muted-foreground pl-6 text-sm">
            Off: they can only read. On: they can also add text at the end of a note, add a video to
            a lesson and mark videos done. Nothing is ever deleted or replaced, and changes only
            work while this app is open. Your AI client may need a restart to see the change.
          </p>
        </div>

        {error !== undefined && (
          <p className="text-destructive text-sm">Couldn't find the MCP server: {String(error)}</p>
        )}
        {info && !info.installed && (
          <p className="text-destructive text-sm">
            The MCP server isn't installed next to the app ({info.path}). Reinstall LearningList.
          </p>
        )}
        {info?.installed && (
          <>
            <Setup
              label="Claude Code"
              hint="Run this once in a terminal:"
              text={claudeCodeCommand(info.path)}
            />
            <Setup
              label="Claude Desktop"
              hint={
                <>
                  Add this to <code>%APPDATA%\Claude\claude_desktop_config.json</code> (Settings →
                  Developer → Edit Config), next to any servers there, then restart Claude Desktop:
                </>
              }
              text={claudeDesktopConfig(info.path)}
            />
            <p className="text-muted-foreground text-sm">
              Other clients: run <code className="break-all">{info.path}</code> over stdio.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Setup({ label, hint, text }: { label: string; hint: ReactNode; text: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success(`${label} setup copied`);
      window.setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      toast.error(`Couldn't copy: ${String(e)}`);
    }
  }

  return (
    <section aria-label={label} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{label}</h3>
        <Button variant="outline" size="sm" onClick={() => void copy()}>
          {copied ? <CheckIcon /> : <CopyIcon />} Copy
        </Button>
      </div>
      <p className="text-muted-foreground text-sm">{hint}</p>
      <pre className="bg-muted overflow-x-auto rounded-md p-3 text-xs">
        <code>{text}</code>
      </pre>
    </section>
  );
}
