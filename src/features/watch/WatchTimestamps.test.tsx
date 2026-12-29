import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { lessonsRepo } from "@/data/lessons";
import { lessonItemsRepo } from "@/data/lessonItems";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";
import { watchPath } from "./paths";

const player = vi.hoisted(() => ({
  cueVideoById: vi.fn(),
  destroy: vi.fn(),
  getCurrentTime: vi.fn(() => 83.4),
  seekTo: vi.fn(),
  playVideo: vi.fn(),
}));

vi.mock(import("@/lib/youtube/iframeApi"), async (importOriginal) => ({
  ...(await importOriginal()),
  createPlayer: vi.fn(async () => player as unknown as YT.Player),
}));

async function openVideo(note: string) {
  const db = createMemoryDb();
  const lesson = await lessonsRepo(db).create({ title: "Rust", description: "" });
  const item = await lessonItemsRepo(db).add({
    lessonId: lesson.id,
    youtubeVideoId: "aaaaaaaaaaa",
    videoTitle: "Ownership",
    metaFetched: true,
    noteMarkdown: note,
  });
  renderApp(watchPath(lesson.id, item.id), db);
  const box = await screen.findByRole("textbox", { name: "Note" });
  return { box: box as HTMLTextAreaElement };
}

// The page loads the editor lazily; load it once up front (slow on CI)
beforeAll(() => import("./NoteEditor"), 30_000);

describe("timestamps on the watch page", () => {
  it("Insert time writes the player's time at the cursor", async () => {
    const user = userEvent.setup();
    const { box } = await openVideo("A\nB");
    box.focus();
    box.setSelectionRange(2, 2);

    await user.click(screen.getByRole("button", { name: "Insert time (Ctrl+Shift+T)" }));
    expect(box).toHaveValue("A\n[01:23] B");
  });

  it("Ctrl+Shift+T does the same", async () => {
    const user = userEvent.setup();
    player.getCurrentTime.mockReturnValue(3723);
    const { box } = await openVideo("");
    await user.click(box);

    await user.keyboard("{Control>}{Shift>}T{/Shift}{/Control}");
    expect(box).toHaveValue("[1:02:03] ");
  });

  it("a timestamp in the preview jumps the video", async () => {
    const user = userEvent.setup();
    await openVideo("- [00:00] intro\n- [12:34] borrowing\n\n`[01:00]` is code");
    await user.click(screen.getByRole("button", { name: "Preview code (ctrl + 9)" }));

    await user.click(await screen.findByRole("link", { name: "[12:34]" }));
    expect(player.seekTo).toHaveBeenCalledWith(754, true);
    expect(player.playVideo).toHaveBeenCalled();
    // Code stays code
    expect(screen.queryByRole("link", { name: "[01:00]" })).toBeNull();
  });

  it("web links in the preview open in the browser, and HTML is cleaned", async () => {
    const user = userEvent.setup();
    await openVideo(
      "[The Book](https://doc.rust-lang.org/book/)\n\n<img src=x onerror=alert(1)><script>alert(2)</script>",
    );
    await user.click(screen.getByRole("button", { name: "Preview code (ctrl + 9)" }));

    await user.click(await screen.findByRole("link", { name: "The Book" }));
    await waitFor(() => expect(openUrl).toHaveBeenCalledWith("https://doc.rust-lang.org/book/"));
    const preview = document.querySelector(".wmde-markdown")!;
    expect(preview.querySelector("script")).toBeNull();
    expect(preview.querySelector("img")?.getAttribute("onerror")).toBeNull();
  });
});
