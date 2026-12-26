import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { lessonsRepo } from "@/data/lessons";
import { lessonItemsRepo } from "@/data/lessonItems";
import { fetchVideoMeta } from "@/lib/youtube/meta";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";

async function lessonWithVideos(...videoIds: string[]) {
  const db = createMemoryDb();
  const lesson = await lessonsRepo(db).create({ title: "Rust", description: "The Book" });
  const items = lessonItemsRepo(db);
  for (const id of videoIds) {
    await items.add({
      lessonId: lesson.id,
      youtubeVideoId: id,
      videoTitle: `Video ${id}`,
      channel: "Chan",
      metaFetched: true,
      noteMarkdown: "",
    });
  }
  return { db, lesson, items };
}

const titles = () =>
  within(screen.getByRole("list", { name: "Videos" }))
    .getAllByRole("listitem")
    .map((li) => li.querySelector(".font-medium")?.textContent);

describe("LessonPage", () => {
  it("shows the lesson and an empty state", async () => {
    const { db, lesson } = await lessonWithVideos();
    renderApp(`/lessons/${lesson.id}`, db);
    expect(await screen.findByRole("heading", { name: "Rust" })).toBeInTheDocument();
    expect(screen.getByText("The Book")).toBeInTheDocument();
    expect(await screen.findByText("No videos yet")).toBeInTheDocument();
  });

  it("adds a video from a link", async () => {
    const user = userEvent.setup();
    const { db, lesson, items } = await lessonWithVideos();
    renderApp(`/lessons/${lesson.id}`, db);

    await user.click(await screen.findByRole("button", { name: "Add video" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("YouTube link"), "https://youtu.be/aaaaaaaaaaa");
    await user.click(within(dialog).getByRole("button", { name: "Add video" }));

    expect(await screen.findByText("Video aaaaaaaaaaa")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const [item] = await items.listByLesson(lesson.id);
    expect(item.noteMarkdown).toMatch(/^# Video aaaaaaaaaaa\n> Source: /);
    const img = screen.getByRole("list", { name: "Videos" }).querySelector("img");
    expect(img).toHaveAttribute("src", "https://i.ytimg.com/vi/aaaaaaaaaaa/mqdefault.jpg");
  });

  it("shows why a link can't be added and keeps the dialog open", async () => {
    const user = userEvent.setup();
    const { db, lesson } = await lessonWithVideos();
    renderApp(`/lessons/${lesson.id}`, db);

    await user.click(await screen.findByRole("button", { name: "Add video" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("YouTube link"), "https://vimeo.com/123");
    await user.click(within(dialog).getByRole("button", { name: "Add video" }));

    expect(await within(dialog).findByText("That's not a YouTube video link")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("fetches missing titles when the lesson opens", async () => {
    const db = createMemoryDb();
    const lesson = await lessonsRepo(db).create({ title: "L" });
    await lessonItemsRepo(db).add({
      lessonId: lesson.id,
      youtubeVideoId: "bbbbbbbbbbb",
      videoTitle: "bbbbbbbbbbb",
      metaFetched: false,
      noteMarkdown: "",
    });
    vi.mocked(fetchVideoMeta).mockResolvedValueOnce({
      ok: true,
      meta: { title: "Fetched later", channel: "C" },
    });
    renderApp(`/lessons/${lesson.id}`, db);
    expect(await screen.findByText("Fetched later")).toBeInTheDocument();
  });

  it("moves a video down and up with the menu", async () => {
    const user = userEvent.setup();
    const { db, lesson, items } = await lessonWithVideos(
      "aaaaaaaaaaa",
      "bbbbbbbbbbb",
      "ccccccccccc",
    );
    renderApp(`/lessons/${lesson.id}`, db);
    await screen.findByText("Video aaaaaaaaaaa");

    await user.click(screen.getByRole("button", { name: "Options for Video aaaaaaaaaaa" }));
    await user.click(await screen.findByRole("menuitem", { name: "Move down" }));
    await waitFor(() =>
      expect(titles()).toEqual(["Video bbbbbbbbbbb", "Video aaaaaaaaaaa", "Video ccccccccccc"]),
    );

    await user.click(screen.getByRole("button", { name: "Options for Video ccccccccccc" }));
    await user.click(await screen.findByRole("menuitem", { name: "Move up" }));
    await waitFor(() =>
      expect(titles()).toEqual(["Video bbbbbbbbbbb", "Video ccccccccccc", "Video aaaaaaaaaaa"]),
    );

    const saved = await items.listByLesson(lesson.id);
    expect(saved.map((i) => i.youtubeVideoId)).toEqual([
      "bbbbbbbbbbb",
      "ccccccccccc",
      "aaaaaaaaaaa",
    ]);
  });

  it("first video can't move up, last can't move down", async () => {
    const user = userEvent.setup();
    const { db, lesson } = await lessonWithVideos("aaaaaaaaaaa", "bbbbbbbbbbb");
    renderApp(`/lessons/${lesson.id}`, db);

    await user.click(await screen.findByRole("button", { name: "Options for Video aaaaaaaaaaa" }));
    expect(await screen.findByRole("menuitem", { name: "Move up" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("removes a video after confirming", async () => {
    const user = userEvent.setup();
    const { db, lesson, items } = await lessonWithVideos("aaaaaaaaaaa", "bbbbbbbbbbb");
    renderApp(`/lessons/${lesson.id}`, db);

    await user.click(await screen.findByRole("button", { name: "Options for Video aaaaaaaaaaa" }));
    await user.click(await screen.findByRole("menuitem", { name: "Remove" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("together with its note");
    await user.click(within(dialog).getByRole("button", { name: "Remove video" }));

    await waitFor(() => expect(titles()).toEqual(["Video bbbbbbbbbbb"]));
    expect(await items.listByLesson(lesson.id)).toHaveLength(1);
  });

  it("says when the lesson doesn't exist", async () => {
    renderApp("/lessons/nope");
    expect(await screen.findByText(/doesn't exist/)).toBeInTheDocument();
  });
});
