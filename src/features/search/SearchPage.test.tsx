import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createData } from "@/data/data";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";

vi.mock(import("@/lib/youtube/iframeApi"), async (importOriginal) => ({
  ...(await importOriginal()),
  createPlayer: vi.fn(() => new Promise<YT.Player>(() => {})),
}));

// The watch page loads the editor lazily; load it up front (slow on CI)
beforeAll(() => import("@/features/watch/NoteEditor"), 30_000);

async function notes() {
  const db = createMemoryDb();
  const data = createData(db);
  const lesson = await data.lessons.create({ title: "Rust" });
  const add = (title: string, note: string) =>
    data.items.add({
      lessonId: lesson.id,
      youtubeVideoId: title.padEnd(11, "x").slice(0, 11),
      videoTitle: title,
      metaFetched: true,
      noteMarkdown: note,
    });
  const lifetimes = await add(
    "Lifetimes",
    "# Lifetimes\n\nThe Borrow checker keeps references valid.",
  );
  await add("Closures", "# Closures\n\nThey capture their environment.");
  return { db, lesson, lifetimes };
}

describe("Search page", () => {
  it("is in the side bar", async () => {
    const user = userEvent.setup();
    const { router } = renderApp("/lessons");
    const nav = screen.getByRole("navigation", { name: "Main" });
    await user.click(within(nav).getByRole("link", { name: /Search/ }));
    expect(router.state.location.pathname).toBe("/search");
    expect(await screen.findByRole("heading", { name: "Search" })).toBeInTheDocument();
  });

  it("finds notes as you type and highlights the words", async () => {
    const user = userEvent.setup();
    const { db } = await notes();
    const { router } = renderApp("/search", db);

    await user.type(screen.getByRole("searchbox"), "borrow");
    const results = await screen.findByRole("list", { name: "Results" });
    const [hit] = within(results).getAllByRole("link");
    expect(within(results).getAllByRole("link")).toHaveLength(1);
    expect(hit).toHaveTextContent("Lifetimes");
    expect(within(hit).getByText("Borrow", { selector: "mark" })).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).toBe("?q=borrow"));

    await user.clear(screen.getByRole("searchbox"));
    await user.type(screen.getByRole("searchbox"), "nothing like this");
    expect(await screen.findByText("Nothing found for “nothing like this”.")).toBeInTheDocument();
  });

  it("opens the video with the found word selected in its note", async () => {
    const user = userEvent.setup();
    const { db, lesson, lifetimes } = await notes();
    const { router } = renderApp("/search?q=checker", db);

    await user.click(await screen.findByRole("link", { name: /Lifetimes/ }));

    expect(router.state.location.pathname).toBe(`/lessons/${lesson.id}/watch/${lifetimes.id}`);
    const note = (await screen.findByRole("textbox", { name: "Note" })) as HTMLTextAreaElement;
    await waitFor(() =>
      expect(note.value.slice(note.selectionStart, note.selectionEnd)).toBe("checker"),
    );
  });
});
