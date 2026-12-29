import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { lessonsRepo } from "@/data/lessons";
import { lessonItemsRepo } from "@/data/lessonItems";
import { settingsRepo } from "@/data/settings";
import { createPlayer } from "@/lib/youtube/iframeApi";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";
import { watchPath } from "./paths";

const fakePlayer = vi.hoisted(() => ({
  cueVideoById: vi.fn(),
  destroy: vi.fn(),
  getCurrentTime: vi.fn(() => 0),
  seekTo: vi.fn(),
  playVideo: vi.fn(),
}));

vi.mock(import("@/lib/youtube/iframeApi"), async (importOriginal) => ({
  ...(await importOriginal()),
  createPlayer: vi.fn(async () => fakePlayer as unknown as YT.Player),
}));

async function lessonWithVideos(...videoIds: string[]) {
  const db = createMemoryDb();
  const lesson = await lessonsRepo(db).create({ title: "Rust", description: "" });
  const items = lessonItemsRepo(db);
  const added = [];
  for (const id of videoIds) {
    added.push(
      await items.add({
        lessonId: lesson.id,
        youtubeVideoId: id,
        videoTitle: `Video ${id}`,
        channel: "Chan",
        metaFetched: true,
        noteMarkdown: `Note for ${id}`,
      }),
    );
  }
  return { db, lesson, items: added };
}

/** Makes the window count as wide (note and video side by side) or narrow. */
function windowIs(size: "wide" | "narrow") {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: size === "wide" && query.includes("min-width"),
        media: query,
        addEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

afterEach(() => vi.restoreAllMocks());

// The page loads the editor lazily; load it once up front, so the first test doesn't have to wait
// for it (slow on CI)
beforeAll(() => import("./NoteEditor"), 30_000);

describe("WatchPage", () => {
  it("opens from the lesson page with the note and the video", async () => {
    const user = userEvent.setup();
    const { db, lesson, items } = await lessonWithVideos("aaaaaaaaaaa", "bbbbbbbbbbb");
    const { router } = renderApp(`/lessons/${lesson.id}`, db);

    await user.click(await screen.findByRole("link", { name: /Video aaaaaaaaaaa/ }));

    expect(router.state.location.pathname).toBe(watchPath(lesson.id, items[0].id));
    expect(await screen.findByRole("heading", { name: "Video aaaaaaaaaaa" })).toBeInTheDocument();
    expect(await screen.findByRole("textbox", { name: "Note" })).toHaveValue(
      "Note for aaaaaaaaaaa",
    );
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Previous/ })).toBeDisabled();
    await waitFor(() => expect(createPlayer).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createPlayer).mock.calls[0][1].videoId).toBe("aaaaaaaaaaa");
    // The whole window: no side bar
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
  });

  it("Next and Previous switch video and note in the same player", async () => {
    const user = userEvent.setup();
    const { db, lesson, items } = await lessonWithVideos("aaaaaaaaaaa", "bbbbbbbbbbb");
    const { router } = renderApp(watchPath(lesson.id, items[0].id), db);
    await waitFor(() => expect(createPlayer).toHaveBeenCalled());

    await user.click(await screen.findByRole("button", { name: /Next/ }));
    expect(await screen.findByRole("heading", { name: "Video bbbbbbbbbbb" })).toBeInTheDocument();
    expect(await screen.findByRole("textbox", { name: "Note" })).toHaveValue(
      "Note for bbbbbbbbbbb",
    );
    expect(router.state.location.pathname).toBe(watchPath(lesson.id, items[1].id));
    expect(screen.getByRole("button", { name: /Next/ })).toBeDisabled();
    await waitFor(() => expect(fakePlayer.cueVideoById).toHaveBeenCalledWith("bbbbbbbbbbb", 0));

    await user.click(screen.getByRole("button", { name: /Previous/ }));
    expect(await screen.findByRole("heading", { name: "Video aaaaaaaaaaa" })).toBeInTheDocument();
    await waitFor(() => expect(fakePlayer.cueVideoById).toHaveBeenLastCalledWith("aaaaaaaaaaa", 0));
    expect(createPlayer).toHaveBeenCalledTimes(1);
  });

  it("goes back to the lesson", async () => {
    const user = userEvent.setup();
    const { db, lesson, items } = await lessonWithVideos("aaaaaaaaaaa");
    const { router } = renderApp(watchPath(lesson.id, items[0].id), db);

    await user.click(await screen.findByRole("link", { name: "Rust" }));
    expect(router.state.location.pathname).toBe(`/lessons/${lesson.id}`);
    expect(await screen.findByRole("heading", { name: "Rust" })).toBeInTheDocument();
  });

  it("puts the video on top in a narrow window", async () => {
    windowIs("narrow");
    const { db, lesson, items } = await lessonWithVideos("aaaaaaaaaaa");
    renderApp(watchPath(lesson.id, items[0].id), db);
    await screen.findByRole("heading", { name: "Video aaaaaaaaaaa" });

    expect(screen.queryByRole("separator")).toBeNull();
    expect(screen.getByRole("region", { name: "Note" }).parentElement).toHaveAttribute(
      "data-layout",
      "narrow",
    );
    // Video first, note below
    const video = screen.getByRole("region", { name: "Video" });
    expect(video.compareDocumentPosition(screen.getByRole("region", { name: "Note" }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("in a wide window, the video is left, the divider moves and its place is remembered", async () => {
    windowIs("wide");
    const user = userEvent.setup();
    const { db, lesson, items } = await lessonWithVideos("aaaaaaaaaaa");
    const view = renderApp(watchPath(lesson.id, items[0].id), db);

    const divider = await screen.findByRole("separator", { name: "Resize video and note" });
    expect(divider).toHaveAttribute("aria-valuenow", "50");
    // Video on the left with the remembered width, note on the right
    const video = screen.getByRole("region", { name: "Video" });
    expect(video).toHaveStyle({ width: "50%" });
    expect(video.compareDocumentPosition(screen.getByRole("region", { name: "Note" }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );

    divider.focus();
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(divider).toHaveAttribute("aria-valuenow", "46");
    await waitFor(async () => expect(await settingsRepo(db).get("watchSplit")).toBe("0.46"));

    view.unmount();
    renderApp(watchPath(lesson.id, items[0].id), db);
    expect(await screen.findByRole("separator")).toHaveAttribute("aria-valuenow", "46");
  });

  it("dragging the divider follows the pointer", async () => {
    windowIs("wide");
    const { db, lesson, items } = await lessonWithVideos("aaaaaaaaaaa");
    renderApp(watchPath(lesson.id, items[0].id), db);
    const divider = await screen.findByRole("separator");
    const container = screen.getByRole("region", { name: "Note" }).parentElement!;
    vi.spyOn(container, "getBoundingClientRect").mockReturnValue({
      left: 0,
      width: 1000,
    } as DOMRect);
    divider.setPointerCapture = () => {};

    act(() => {
      fireEvent.pointerDown(divider, { button: 0, pointerId: 1, clientX: 500 });
      fireEvent.pointerMove(divider, { pointerId: 1, clientX: 300 });
    });
    expect(divider).toHaveAttribute("aria-valuenow", "30");
    expect(screen.getByRole("region", { name: "Video" })).toHaveClass("pointer-events-none");
    act(() => {
      fireEvent.pointerUp(divider, { pointerId: 1, clientX: 300 });
    });
    expect(screen.getByRole("region", { name: "Video" })).not.toHaveClass("pointer-events-none");
    await waitFor(async () => expect(await settingsRepo(db).get("watchSplit")).toBe("0.3"));
  });

  it("says so when the video doesn't exist", async () => {
    const { db, lesson } = await lessonWithVideos("aaaaaaaaaaa");
    renderApp(watchPath(lesson.id, "nope"), db);
    expect(
      await screen.findByText("This video isn't in the lesson (any more)."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Rust" })).toBeInTheDocument();
  });
});
