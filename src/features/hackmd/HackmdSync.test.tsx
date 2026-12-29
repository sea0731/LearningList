import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

const onHackmd = (content: string): HackmdNote => ({
  id: "n1",
  title: "T",
  tags: [],
  lastChangedAt: 5,
  publishLink: null,
  content,
});

/** A video whose note is linked to HackMD note n1, last synced with text "v1". */
async function linkedVideo({ localEdit }: { localEdit?: string } = {}) {
  const db = createMemoryDb();
  const lesson = await lessonsRepo(db).create({ title: "Rust", description: "" });
  const items = lessonItemsRepo(db);
  const item = await items.add({
    lessonId: lesson.id,
    youtubeVideoId: "aaaaaaaaaaa",
    videoTitle: "Ownership",
    metaFetched: true,
    noteMarkdown: "",
  });
  await items.linkHackmd(item.id, { noteId: "n1", content: "v1", seenAt: "1" });
  if (localEdit !== undefined) await items.updateNote(item.id, localEdit);
  vi.mocked(hackmdCommands.status).mockResolvedValue({ connected: true });
  const view = renderApp(watchPath(lesson.id, item.id), db);
  return { items, item, view };
}

const note = () => screen.getByRole("textbox", { name: "Note" });

beforeAll(() => import("@/features/watch/NoteEditor"), 30_000);

describe("Sync with HackMD", () => {
  it("loads HackMD's newer text when the video opens", async () => {
    vi.mocked(hackmdCommands.note).mockResolvedValueOnce(onHackmd("edited on HackMD"));
    await linkedVideo();

    await waitFor(() => expect(note()).toHaveValue("edited on HackMD"));
    expect(await screen.findByText("In sync with HackMD")).toBeInTheDocument();
    expect(note()).not.toHaveAttribute("readonly");
  });

  it("sends what was typed (at the latest when the video is left)", async () => {
    const user = userEvent.setup();
    vi.mocked(hackmdCommands.note).mockResolvedValue(onHackmd("v1"));
    const { items, item, view } = await linkedVideo();
    await screen.findByText("In sync with HackMD");

    await user.type(note(), " more");
    // Generous timeouts: autosave waits a moment, and the full test run can be slow
    await waitFor(async () => expect((await items.get(item.id))?.hackmdDirty).toBe(true), {
      timeout: 5000,
    });
    view.unmount();

    await waitFor(() => expect(hackmdCommands.update).toHaveBeenCalledWith("n1", "v1 more"), {
      timeout: 5000,
    });
    await waitFor(async () => expect((await items.get(item.id))?.hackmdDirty).toBe(false));
    vi.mocked(hackmdCommands.note).mockReset();
  });

  it("asks when the note changed on HackMD and in the app; Keep mine sends the app's", async () => {
    const user = userEvent.setup();
    vi.mocked(hackmdCommands.note).mockResolvedValueOnce(onHackmd("changed on HackMD"));
    const { items, item } = await linkedVideo({ localEdit: "changed in the app" });

    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("textbox", { name: /Yours/ })).toHaveValue("changed in the app");
    expect(dialog.getByRole("textbox", { name: /HackMD's/ })).toHaveValue("changed on HackMD");
    expect(hackmdCommands.update).not.toHaveBeenCalled();

    await user.click(dialog.getByRole("button", { name: "Keep mine" }));
    await waitFor(() =>
      expect(hackmdCommands.update).toHaveBeenCalledWith("n1", "changed in the app"),
    );
    expect(await screen.findByText("In sync with HackMD")).toBeInTheDocument();
    expect((await items.get(item.id))?.hackmdDirty).toBe(false);
  });

  it("Take HackMD's replaces the app's text", async () => {
    const user = userEvent.setup();
    vi.mocked(hackmdCommands.note).mockResolvedValueOnce(onHackmd("changed on HackMD"));
    await linkedVideo({ localEdit: "changed in the app" });

    await user.click(await screen.findByRole("button", { name: "Take HackMD's" }));
    await waitFor(() => expect(note()).toHaveValue("changed on HackMD"));
    expect(hackmdCommands.update).not.toHaveBeenCalled();
  });

  it("keeps the text in the app when HackMD can't be reached, and can try again", async () => {
    const user = userEvent.setup();
    vi.mocked(hackmdCommands.note).mockRejectedValueOnce({ kind: "offline", message: "down" });
    const { items, item } = await linkedVideo({ localEdit: "written offline" });

    expect(await screen.findByText("Not sent to HackMD; kept in the app")).toBeInTheDocument();
    expect(note()).toHaveValue("written offline");

    vi.mocked(hackmdCommands.note).mockResolvedValueOnce(onHackmd("v1"));
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(hackmdCommands.update).toHaveBeenCalledWith("n1", "written offline"),
    );
    await waitFor(async () => expect((await items.get(item.id))?.hackmdDirty).toBe(false));
  });
});
