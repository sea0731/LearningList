import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { lessonsRepo } from "@/data/lessons";
import { lessonItemsRepo } from "@/data/lessonItems";
import { watchPath } from "@/features/watch/paths";
import { hackmdCommands, type HackmdNote } from "@/lib/hackmdCommands";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";

vi.mock(import("@/lib/youtube/iframeApi"), async (importOriginal) => ({
  ...(await importOriginal()),
  createPlayer: vi.fn(
    async () => ({ cueVideoById: vi.fn(), destroy: vi.fn() }) as unknown as YT.Player,
  ),
}));

const hackmdNote = (id: string, title: string, content: string): HackmdNote => ({
  id,
  title,
  tags: [],
  lastChangedAt: 1_700_000_000_000,
  publishLink: null,
  content,
});

async function openVideo({ connected = true, linked = false } = {}) {
  const user = userEvent.setup();
  const db = createMemoryDb();
  const lesson = await lessonsRepo(db).create({ title: "Rust", description: "" });
  const items = lessonItemsRepo(db);
  const item = await items.add({
    lessonId: lesson.id,
    youtubeVideoId: "aaaaaaaaaaa",
    videoTitle: "Ownership",
    metaFetched: true,
    noteMarkdown: "# Local note",
  });
  if (linked) {
    await items.linkHackmd(item.id, { noteId: "n1", content: "# Linked copy", seenAt: "1" });
  }
  vi.mocked(hackmdCommands.status).mockResolvedValue({ connected });
  renderApp(watchPath(lesson.id, item.id), db);
  const note = await screen.findByRole("textbox", { name: "Note" });
  const menu = async (name: string) => {
    await user.click(screen.getByRole("button", { name: /^HackMD/ }));
    await user.click(await screen.findByRole("menuitem", { name }));
  };
  return { user, db, items, item, note, menu };
}

beforeAll(() => import("@/features/watch/NoteEditor"), 30_000);

describe("HackMD menu on the note", () => {
  it("points to Settings when HackMD isn't connected", async () => {
    const { user } = await openVideo({ connected: false });
    await user.click(screen.getByRole("button", { name: /^HackMD/ }));
    expect(
      await screen.findByRole("menuitem", { name: /Connect HackMD in Settings/ }),
    ).toHaveAttribute("href", "/settings");
  });

  it("creates the note in HackMD from the local text and links it", async () => {
    vi.mocked(hackmdCommands.create).mockResolvedValueOnce(
      hackmdNote("new1", "Local note", "# Local note"),
    );
    const { items, item, menu } = await openVideo();

    await menu("Create in HackMD");

    await waitFor(() => expect(hackmdCommands.create).toHaveBeenCalledWith("# Local note"));
    await waitFor(async () =>
      expect(await items.get(item.id)).toMatchObject({
        noteSource: "hackmd",
        hackmdNoteId: "new1",
        hackmdSeenAt: "1700000000000",
      }),
    );
    expect(await screen.findByRole("button", { name: /HackMD: linked/ })).toBeInTheDocument();
  });

  it("links a note picked with search; the editor shows its text", async () => {
    vi.mocked(hackmdCommands.notes).mockResolvedValueOnce([
      { ...hackmdNote("n1", "Rust ownership", ""), tags: ["rust"] },
      hackmdNote("n2", "Cooking", ""),
    ]);
    vi.mocked(hackmdCommands.note).mockResolvedValueOnce(
      hackmdNote("n1", "Rust ownership", "# From HackMD"),
    );
    const { user, items, item, menu } = await openVideo();

    await menu("Link HackMD note…");
    const dialog = within(await screen.findByRole("dialog"));
    await dialog.findByText("Cooking");
    await user.type(dialog.getByRole("textbox", { name: "Search HackMD notes" }), "rust");
    expect(dialog.queryByText("Cooking")).toBeNull();
    await user.click(dialog.getByRole("button", { name: /Rust ownership/ }));

    expect(hackmdCommands.note).toHaveBeenCalledWith("n1");
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("# From HackMD"),
    );
    expect((await items.get(item.id))?.hackmdNoteId).toBe("n1");
  });

  it("opens a linked note in HackMD", async () => {
    const { menu } = await openVideo({ linked: true });
    await menu("Open in HackMD");
    expect(openUrl).toHaveBeenCalledWith("https://hackmd.io/n1");
  });

  it("unlinks after asking, copying HackMD's text into the app", async () => {
    // Once for the check when the video opens, once for Unlink
    vi.mocked(hackmdCommands.note)
      .mockResolvedValueOnce(hackmdNote("n1", "T", "# Linked copy"))
      .mockResolvedValueOnce(hackmdNote("n1", "T", "# Newest on HackMD"));
    const { user, items, item, menu } = await openVideo({ linked: true });

    await menu("Unlink");
    await user.click(await screen.findByRole("button", { name: "Unlink" }));

    await waitFor(async () =>
      expect(await items.get(item.id)).toMatchObject({
        noteSource: "local",
        hackmdNoteId: null,
        noteMarkdown: "# Newest on HackMD",
      }),
    );
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("# Newest on HackMD"),
    );
  });
});
