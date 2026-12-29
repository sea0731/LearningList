import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { lessonsRepo } from "@/data/lessons";
import { lessonItemsRepo } from "@/data/lessonItems";
import { createPlayer, PlayerState } from "@/lib/youtube/iframeApi";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";
import { watchPath } from "./paths";

const fakePlayer = vi.hoisted(() => ({
  state: -1,
  cueVideoById: vi.fn(),
  destroy: vi.fn(),
  seekTo: vi.fn(),
  playVideo: vi.fn(),
  pauseVideo: vi.fn(),
  getCurrentTime: () => 0,
  getDuration: () => 600,
  getPlayerState() {
    return this.state;
  },
}));

vi.mock(import("@/lib/youtube/iframeApi"), async (importOriginal) => ({
  ...(await importOriginal()),
  createPlayer: vi.fn(async () => fakePlayer as unknown as YT.Player),
}));

beforeAll(() => import("./NoteEditor"), 30_000);
beforeEach(() => {
  fakePlayer.state = PlayerState.PAUSED;
});

async function watching(...videoIds: string[]) {
  const db = createMemoryDb();
  const lesson = await lessonsRepo(db).create({ title: "Rust" });
  const items = [];
  for (const id of videoIds) {
    items.push(
      await lessonItemsRepo(db).add({
        lessonId: lesson.id,
        youtubeVideoId: id,
        videoTitle: `Video ${id}`,
        metaFetched: true,
        noteMarkdown: `Note for ${id}`,
      }),
    );
  }
  const app = renderApp(watchPath(lesson.id, items[0].id), db);
  await waitFor(() => expect(createPlayer).toHaveBeenCalled());
  await screen.findByRole("textbox", { name: "Note" });
  return { ...app, lesson, items };
}

describe("Watch page keys", () => {
  it("Ctrl+Shift+Space plays and pauses, also while typing in the note", async () => {
    const user = userEvent.setup();
    await watching("aaaaaaaaaaa");

    await user.click(screen.getByRole("textbox", { name: "Note" }));
    await user.keyboard("{Control>}{Shift>}{ }{/Shift}{/Control}");
    expect(fakePlayer.playVideo).toHaveBeenCalledTimes(1);

    fakePlayer.state = PlayerState.PLAYING;
    await user.keyboard("{Control>}{Shift>}{ }{/Shift}{/Control}");
    expect(fakePlayer.pauseVideo).toHaveBeenCalledTimes(1);
    // The note didn't get a space
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("Note for aaaaaaaaaaa");
  });

  it("K plays and pauses, but is just a letter in the note", async () => {
    const user = userEvent.setup();
    await watching("aaaaaaaaaaa");

    await user.click(screen.getByRole("heading", { name: "Video aaaaaaaaaaa" }));
    await user.keyboard("k");
    expect(fakePlayer.playVideo).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("textbox", { name: "Note" }));
    await user.keyboard("k");
    expect(fakePlayer.playVideo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("Note for aaaaaaaaaaak");
  });

  it("Alt+→ and Alt+← go to the next and previous video", async () => {
    const user = userEvent.setup();
    const { router, lesson, items } = await watching("aaaaaaaaaaa", "bbbbbbbbbbb");

    await user.keyboard("{Alt>}{ArrowRight}{/Alt}");
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(watchPath(lesson.id, items[1].id)),
    );
    // No video after the last one
    await user.keyboard("{Alt>}{ArrowRight}{/Alt}");
    expect(router.state.location.pathname).toBe(watchPath(lesson.id, items[1].id));

    await user.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(watchPath(lesson.id, items[0].id)),
    );
  });

  it("shows the keys under the video and on the buttons", async () => {
    await watching("aaaaaaaaaaa", "bbbbbbbbbbb");
    expect(screen.getByLabelText("Keyboard shortcuts")).toHaveTextContent("Ctrl+Shift+Space");
    expect(screen.getByRole("button", { name: /Next/ })).toHaveAttribute(
      "title",
      "Next video (Alt+→)",
    );
  });
});
