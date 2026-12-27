import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { lessonsRepo } from "@/data/lessons";
import { lessonItemsRepo } from "@/data/lessonItems";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";

async function dbWithLessons(...titles: string[]) {
  const db = createMemoryDb();
  const lessons = lessonsRepo(db);
  const created = [];
  for (const title of titles) created.push(await lessons.create({ title }));
  return { db, lessons, created };
}

describe("App frame", () => {
  it("opens on the lessons list and has a side bar", async () => {
    const { router } = renderApp("/");
    expect(await screen.findByRole("heading", { name: "Lessons" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/lessons");

    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: /Lessons/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByText("Search")).toBeInTheDocument();
  });

  it("goes to Settings from the side bar", async () => {
    const user = userEvent.setup();
    renderApp("/lessons");
    const nav = screen.getByRole("navigation", { name: "Main" });
    await user.click(within(nav).getByRole("link", { name: /Settings/ }));
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
  });
});

describe("LessonsPage", () => {
  it("shows an empty state", async () => {
    renderApp("/lessons");
    expect(await screen.findByText("No lessons yet")).toBeInTheDocument();
  });

  it("creates a lesson and opens it", async () => {
    const user = userEvent.setup();
    const { router, db } = renderApp("/lessons");

    await user.click(await screen.findByRole("button", { name: "New lesson" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Rust for beginners");
    await user.type(within(dialog).getByLabelText(/Description/), "The Book, ch. 1-6");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));

    expect(await screen.findByRole("heading", { name: "Rust for beginners" })).toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(/^\/lessons\/[0-9a-f-]{36}$/);
    expect((await lessonsRepo(db).list())[0]).toMatchObject({
      title: "Rust for beginners",
      description: "The Book, ch. 1-6",
    });
  });

  it("asks for a title", async () => {
    const user = userEvent.setup();
    renderApp("/lessons");
    await user.click(await screen.findByRole("button", { name: "New lesson" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    expect(within(dialog).getByText("Give the lesson a title")).toBeInTheDocument();
  });

  it("lists lessons with their number of videos", async () => {
    const { db, created } = await dbWithLessons("Rust", "React");
    await lessonItemsRepo(db).add({
      lessonId: created[0].id,
      youtubeVideoId: "abc",
      videoTitle: "Intro",
      metaFetched: true,
      noteMarkdown: "",
    });
    renderApp("/lessons", db);

    const list = await screen.findByRole("list", { name: "Lessons" });
    const cards = within(list).getAllByRole("listitem");
    expect(cards).toHaveLength(2);
    const rust = cards.find((c) => within(c).queryByRole("link", { name: "Rust" }))!;
    expect(rust).toHaveTextContent("1 video · created just now");
    const react = cards.find((c) => within(c).queryByRole("link", { name: "React" }))!;
    expect(react).toHaveTextContent("0 videos");
  });

  it("renames a lesson", async () => {
    const user = userEvent.setup();
    const { db, lessons, created } = await dbWithLessons("Old name");
    renderApp("/lessons", db);

    await user.click(await screen.findByRole("button", { name: "Options for Old name" }));
    await user.click(await screen.findByRole("menuitem", { name: "Rename" }));
    const dialog = await screen.findByRole("dialog");
    const title = within(dialog).getByLabelText("Title");
    expect(title).toHaveValue("Old name");
    await user.clear(title);
    await user.type(title, "New name");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("link", { name: "New name" })).toBeInTheDocument();
    expect((await lessons.get(created[0].id))?.title).toBe("New name");
  });

  it("deletes a lesson only after confirming", async () => {
    const user = userEvent.setup();
    const { db, lessons } = await dbWithLessons("Keep", "Remove me");
    renderApp("/lessons", db);

    await user.click(await screen.findByRole("button", { name: "Options for Remove me" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    let dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(await lessons.list()).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Options for Remove me" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete lesson" }));

    await waitFor(() => expect(screen.queryByRole("link", { name: "Remove me" })).toBeNull());
    expect((await lessons.list()).map((l) => l.title)).toEqual(["Keep"]);
  });

  it("opening a lesson marks it as opened", async () => {
    const { db, lessons, created } = await dbWithLessons("Rust");
    renderApp(`/lessons/${created[0].id}`, db);
    expect(await screen.findByRole("heading", { name: "Rust" })).toBeInTheDocument();
    await waitFor(async () =>
      expect((await lessons.get(created[0].id))?.lastOpenedAt).not.toBeNull(),
    );
  });
});
