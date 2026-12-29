import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { lessonsRepo } from "@/data/lessons";
import { lessonItemsRepo } from "@/data/lessonItems";
import { settingsRepo } from "@/data/settings";
import { localDay, studyLogRepo } from "@/data/studyLog";
import { createPlayer, PlayerState } from "@/lib/youtube/iframeApi";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";
import { watchPath } from "./paths";
import { PROGRESS_EVERY_MS } from "./useWatchProgress";

/** A player whose time, length and state the test sets. */
const fakePlayer = vi.hoisted(() => ({
  time: 0,
  duration: 600,
  state: -1,
  cueVideoById: vi.fn(),
  destroy: vi.fn(),
  seekTo: vi.fn(),
  playVideo: vi.fn(),
  getCurrentTime() {
    return this.time;
  },
  getDuration() {
    return this.duration;
  },
  getPlayerState() {
    return this.state;
  },
}));

vi.mock(import("@/lib/youtube/iframeApi"), async (importOriginal) => ({
  ...(await importOriginal()),
  createPlayer: vi.fn(async () => fakePlayer as unknown as YT.Player),
}));

async function lessonWithVideos(...videoIds: string[]) {
  const db = createMemoryDb();
  const lesson = await lessonsRepo(db).create({ title: "Rust" });
  const items = lessonItemsRepo(db);
  const added = [];
  for (const id of videoIds) {
    added.push(
      await items.add({
        lessonId: lesson.id,
        youtubeVideoId: id,
        videoTitle: `Video ${id}`,
        metaFetched: true,
        noteMarkdown: `Note for ${id}`,
      }),
    );
  }
  return { db, lesson, items, added };
}

beforeAll(() => import("./NoteEditor"), 30_000);

beforeEach(() => {
  Object.assign(fakePlayer, { time: 0, duration: 600, state: PlayerState.UNSTARTED });
  vi.clearAllMocks();
});

afterEach(() => vi.useRealTimers());

describe("Watch progress", () => {
  it("continues a video where it was left", async () => {
    const { db, lesson, items, added } = await lessonWithVideos("aaaaaaaaaaa");
    await items.savePosition(added[0].id, 125.4);
    renderApp(watchPath(lesson.id, added[0].id), db);

    await waitFor(() => expect(createPlayer).toHaveBeenCalled());
    expect(vi.mocked(createPlayer).mock.calls[0][1].startSeconds).toBe(125);
  });

  it("keeps the position when the video is left, and continues there when it's back", async () => {
    const user = userEvent.setup();
    const { db, lesson, items, added } = await lessonWithVideos("aaaaaaaaaaa", "bbbbbbbbbbb");
    renderApp(watchPath(lesson.id, added[0].id), db);
    await waitFor(() => expect(createPlayer).toHaveBeenCalled());

    // Watched up to 3:20, then paused
    Object.assign(fakePlayer, { time: 200, state: PlayerState.PAUSED });
    await user.click(await screen.findByRole("button", { name: /Next/ }));
    await screen.findByRole("heading", { name: "Video bbbbbbbbbbb" });
    await waitFor(async () => expect((await items.get(added[0].id))?.lastPosition).toBe(200));
    await waitFor(() => expect(fakePlayer.cueVideoById).toHaveBeenCalledWith("bbbbbbbbbbb", 0));

    // b was only cued, never played: its position stays
    Object.assign(fakePlayer, { time: 0, state: PlayerState.CUED });
    await user.click(screen.getByRole("button", { name: /Previous/ }));
    await waitFor(() =>
      expect(fakePlayer.cueVideoById).toHaveBeenLastCalledWith("aaaaaaaaaaa", 200),
    );
    expect((await items.get(added[1].id))?.lastPosition).toBe(0);
  });

  it("saves the position while playing and marks the video done near the end", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { db, lesson, items, added } = await lessonWithVideos("aaaaaaaaaaa");
    renderApp(watchPath(lesson.id, added[0].id), db);
    expect(await screen.findByRole("button", { name: "Mark done" })).toBeInTheDocument();

    Object.assign(fakePlayer, { time: 300, state: PlayerState.PLAYING });
    act(() => vi.advanceTimersByTime(PROGRESS_EVERY_MS));
    await waitFor(async () => expect((await items.get(added[0].id))?.lastPosition).toBe(300));

    Object.assign(fakePlayer, { time: 580 });
    act(() => vi.advanceTimersByTime(PROGRESS_EVERY_MS));
    expect(await screen.findByRole("button", { name: "Done" })).toBeInTheDocument();
    // Finished: the next time starts from the beginning
    await waitFor(async () =>
      expect(await items.get(added[0].id)).toMatchObject({ done: true, lastPosition: 0 }),
    );
  });

  it("Done marks the video watched, and the lesson card counts it", async () => {
    const user = userEvent.setup();
    const { db, lesson, items, added } = await lessonWithVideos("aaaaaaaaaaa", "bbbbbbbbbbb");
    renderApp(watchPath(lesson.id, added[0].id), db);

    await user.click(await screen.findByRole("button", { name: "Mark done" }));
    expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
    await waitFor(async () => expect((await items.get(added[0].id))?.done).toBe(true));

    await user.click(screen.getByRole("link", { name: "Rust" }));
    expect(
      await within(await screen.findByRole("list", { name: "Videos" })).findByText("Done"),
    ).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Main" });
    await user.click(within(nav).getByRole("link", { name: /Lessons/ }));
    expect(await screen.findByText(/1 \/ 2 done/)).toBeInTheDocument();
  });

  it("the lesson page's video menu marks a video done and not done", async () => {
    const user = userEvent.setup();
    const { db, lesson, items, added } = await lessonWithVideos("aaaaaaaaaaa");
    renderApp(`/lessons/${lesson.id}`, db);

    await user.click(await screen.findByRole("button", { name: "Options for Video aaaaaaaaaaa" }));
    await user.click(await screen.findByRole("menuitem", { name: "Mark as done" }));
    const videos = await screen.findByRole("list", { name: "Videos" });
    expect(await within(videos).findByText("Done")).toBeInTheDocument();
    expect((await items.get(added[0].id))?.done).toBe(true);

    await user.click(screen.getByRole("button", { name: "Options for Video aaaaaaaaaaa" }));
    await user.click(await screen.findByRole("menuitem", { name: "Mark as not done" }));
    await waitFor(() => expect(within(videos).queryByText("Done")).toBeNull());
    expect((await items.get(added[0].id))?.done).toBe(false);
  });
});

describe("Study log from the watch page", () => {
  it("counts the time the video plays and the note saves for today", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const user = userEvent.setup();
    const { db, lesson, added } = await lessonWithVideos("aaaaaaaaaaa", "bbbbbbbbbbb");
    // The one-time fill-in from older notes is done already
    await settingsRepo(db).set("studyLogNotesFilled", "yes");
    renderApp(watchPath(lesson.id, added[0].id), db);
    await screen.findByRole("button", { name: "Mark done" });
    const today = () => studyLogRepo(db).onDay(localDay());

    // Paused: nothing counted
    Object.assign(fakePlayer, { time: 10, state: PlayerState.PAUSED });
    act(() => vi.advanceTimersByTime(PROGRESS_EVERY_MS * 3));
    // Playing for 35 seconds: written once 30 s are together...
    Object.assign(fakePlayer, { state: PlayerState.PLAYING });
    for (let i = 0; i < 7; i++) {
      fakePlayer.time += 5;
      act(() => vi.advanceTimersByTime(PROGRESS_EVERY_MS));
    }
    await waitFor(async () => expect(await today()).toMatchObject([{ watchedSeconds: 30 }]));

    // ...and the rest when the video is left
    await user.type(await screen.findByRole("textbox", { name: "Note" }), " more");
    await user.click(screen.getByRole("button", { name: /Next/ }));
    await screen.findByRole("heading", { name: "Video bbbbbbbbbbb" });
    await waitFor(async () =>
      expect(await today()).toMatchObject([
        { itemId: added[0].id, watchedSeconds: 35, noteEdits: 1 },
      ]),
    );
  });
});
