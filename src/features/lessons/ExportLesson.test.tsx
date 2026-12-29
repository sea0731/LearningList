import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createData } from "@/data/data";
import { dialogs } from "@/lib/dialogs";
import { exportFile } from "@/lib/exportFile";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";

async function lessonWithVideo() {
  const db = createMemoryDb();
  const data = createData(db);
  const lesson = await data.lessons.create({ title: "Rust: basics" });
  await data.items.add({
    lessonId: lesson.id,
    youtubeVideoId: "aaaaaaaaaaa",
    videoTitle: "Ownership",
    metaFetched: true,
    noteMarkdown: "# Ownership\n\nMoves and copies",
  });
  return { db, lesson };
}

describe("Export a lesson", () => {
  it("saves all videos and notes as one Markdown file where the user chose", async () => {
    const user = userEvent.setup();
    const { db, lesson } = await lessonWithVideo();
    vi.mocked(dialogs.saveMarkdown).mockResolvedValueOnce("C:\\Notes\\Rust- basics.md");
    renderApp(`/lessons/${lesson.id}`, db);

    await user.click(await screen.findByRole("button", { name: "Export" }));

    expect(dialogs.saveMarkdown).toHaveBeenCalledWith("Rust- basics.md");
    await waitFor(() => expect(exportFile.saveMarkdown).toHaveBeenCalled());
    const [path, text] = vi.mocked(exportFile.saveMarkdown).mock.calls[0];
    expect(path).toBe("C:\\Notes\\Rust- basics.md");
    expect(text).toContain("# Rust: basics");
    expect(text).toContain("## 1. Ownership");
    expect(text).toContain("Moves and copies");
    expect(await screen.findByText("Exported to C:\\Notes\\Rust- basics.md")).toBeInTheDocument();
  });

  it("does nothing when the save dialog is cancelled, and is off without videos", async () => {
    const user = userEvent.setup();
    const { db, lesson } = await lessonWithVideo();
    renderApp(`/lessons/${lesson.id}`, db);

    await user.click(await screen.findByRole("button", { name: "Export" }));
    await waitFor(() => expect(dialogs.saveMarkdown).toHaveBeenCalled());
    expect(exportFile.saveMarkdown).not.toHaveBeenCalled();

    const empty = await createData(db).lessons.create({ title: "Empty" });
    renderApp(`/lessons/${empty.id}`, db);
    expect(await screen.findByText("No videos yet")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Export" }).at(-1)).toBeDisabled();
  });
});
