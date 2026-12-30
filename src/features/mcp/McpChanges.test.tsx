import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createData } from "@/data/data";
import { watchPath } from "@/features/watch/paths";
import { mcpCommands } from "@/lib/mcpCommands";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";
import type { McpRequest } from "./handleMcpRequest";

vi.mock(import("@/lib/youtube/iframeApi"), async (importOriginal) => ({
  ...(await importOriginal()),
  createPlayer: vi.fn(() => new Promise<YT.Player>(() => {})),
}));

// The watch page loads the editor lazily; load it up front (slow on CI)
beforeAll(() => import("@/features/watch/NoteEditor"), 30_000);

async function lesson(writes: "on" | "off" = "on") {
  const db = createMemoryDb();
  const data = createData(db);
  await data.settings.set("studyLogNotesFilled", "yes");
  await data.settings.set("mcpWrites", writes);
  const rust = await data.lessons.create({ title: "Rust" });
  const video = await data.items.add({
    lessonId: rust.id,
    youtubeVideoId: "aaaaaaaaaaa",
    videoTitle: "Ownership",
    metaFetched: true,
    noteMarkdown: "My note",
  });
  return { db, data, rust, video };
}

/** What the app does with a request from an AI client, as the Rust side would send it. */
async function request(tool: string, args: Record<string, unknown>, id = 7) {
  await waitFor(() => expect(mcpCommands.onRequest).toHaveBeenCalled());
  const handler = vi.mocked(mcpCommands.onRequest).mock.calls.at(-1)![0];
  act(() => handler({ id, tool, args } satisfies McpRequest));
  await waitFor(() =>
    expect(mcpCommands.reply).toHaveBeenCalledWith(id, expect.any(Boolean), expect.any(String)),
  );
  const [, ok, message] = vi.mocked(mcpCommands.reply).mock.calls.at(-1)!;
  return { ok, message };
}

describe("Changes from AI clients", () => {
  it("adds to the open note, and what you type next keeps it", async () => {
    const user = userEvent.setup();
    const { db, data, rust, video } = await lesson();
    renderApp(watchPath(rust.id, video.id), db);
    const note = await screen.findByRole("textbox", { name: "Note" });

    expect(await request("append_to_note", { video_id: video.id, text: "## Quiz" })).toMatchObject({
      ok: true,
    });
    await waitFor(() => expect(note).toHaveValue("My note\n\n## Quiz\n"));
    expect(await screen.findByText(/An AI client added to the note/)).toBeInTheDocument();

    await user.type(note, "- one");
    expect(note).toHaveValue("My note\n\n## Quiz\n- one");
    await waitFor(
      async () =>
        expect((await data.items.get(video.id))?.noteMarkdown).toBe("My note\n\n## Quiz\n- one"),
      { timeout: 5000 },
    );
  });

  it("shows a video marked done on the watch page", async () => {
    const { db, rust, video } = await lesson();
    renderApp(watchPath(rust.id, video.id), db);
    const button = await screen.findByRole("button", { name: /Mark done/ });
    await request("mark_done", { video_id: video.id });
    await waitFor(() => expect(button).toHaveTextContent("Done"));
  });

  it("shows a video added to the open lesson", async () => {
    const { db, rust } = await lesson();
    renderApp(`/lessons/${rust.id}`, db);
    const list = await screen.findByRole("list", { name: "Videos" });
    await request("add_video", { lesson_id: rust.id, youtube_url: "https://youtu.be/bbbbbbbbbbb" });
    expect(await within(list).findByText("Video bbbbbbbbbbb")).toBeInTheDocument();
  });

  it("answers no while changes are turned off", async () => {
    const { db, data, rust, video } = await lesson("off");
    renderApp(`/lessons/${rust.id}`, db);
    const answer = await request("mark_done", { video_id: video.id });
    expect(answer).toMatchObject({ ok: false, message: expect.stringContaining("turned off") });
    expect((await data.items.get(video.id))?.done).toBe(false);
  });

  it("is turned on and off in Settings", async () => {
    const user = userEvent.setup();
    const { db, data } = await lesson("off");
    renderApp("/settings", db);
    const box = await screen.findByRole("checkbox", { name: "Allow AI clients to make changes" });
    await waitFor(() => expect(box).toBeEnabled());
    expect(box).not.toBeChecked();
    await user.click(box);
    await waitFor(async () => expect(await data.settings.get("mcpWrites")).toBe("on"));
    await waitFor(() => expect(box).toBeChecked());
  });
});
