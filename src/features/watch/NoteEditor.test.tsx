import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { lessonsRepo } from "@/data/lessons";
import { lessonItemsRepo } from "@/data/lessonItems";
import { runBeforeClose } from "@/lib/beforeClose";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";
import { watchPath } from "./paths";

vi.mock(import("@/lib/youtube/iframeApi"), async (importOriginal) => ({
  ...(await importOriginal()),
  createPlayer: vi.fn(
    async () =>
      ({
        cueVideoById: vi.fn(),
        destroy: vi.fn(),
        getCurrentTime: () => 0,
      }) as unknown as YT.Player,
  ),
}));

async function lessonWithVideos(...videoIds: string[]) {
  const db = createMemoryDb();
  const lesson = await lessonsRepo(db).create({ title: "Rust", description: "" });
  const repo = lessonItemsRepo(db);
  const items = [];
  for (const id of videoIds) {
    items.push(
      await repo.add({
        lessonId: lesson.id,
        youtubeVideoId: id,
        videoTitle: `Video ${id}`,
        metaFetched: true,
        noteMarkdown: `Note ${id}`,
      }),
    );
  }
  return { db, lesson, items, repo };
}

const noteBox = () => screen.findByRole("textbox", { name: "Note" });
const status = () => screen.getByRole("status");

// The page loads the editor lazily; load it once up front, so the first test doesn't have to wait
// for it (slow on CI)
beforeAll(() => import("./NoteEditor"), 30_000);

describe("NoteEditor", () => {
  it("saves a second after typing stops", async () => {
    const user = userEvent.setup();
    const { db, lesson, items, repo } = await lessonWithVideos("aaaaaaaaaaa");
    renderApp(watchPath(lesson.id, items[0].id), db);

    const box = await noteBox();
    expect(status()).toHaveTextContent("Saved");
    await user.type(box, " more");
    expect(status()).toHaveTextContent("Saving…");
    // Not right away
    expect((await repo.get(items[0].id))?.noteMarkdown).toBe("Note aaaaaaaaaaa");

    await waitFor(() => expect(status()).toHaveTextContent("Saved"), { timeout: 3000 });
    expect((await repo.get(items[0].id))?.noteMarkdown).toBe("Note aaaaaaaaaaa more");
  });

  it("saves right away when leaving the video, and shows the text when coming back", async () => {
    const user = userEvent.setup();
    const { db, lesson, items, repo } = await lessonWithVideos("aaaaaaaaaaa", "bbbbbbbbbbb");
    renderApp(watchPath(lesson.id, items[0].id), db);

    await user.type(await noteBox(), "!");
    await user.click(screen.getByRole("button", { name: /Next/ }));
    expect(await noteBox()).toHaveValue("Note bbbbbbbbbbb");
    await waitFor(async () =>
      expect((await repo.get(items[0].id))?.noteMarkdown).toBe("Note aaaaaaaaaaa!"),
    );

    await user.click(screen.getByRole("button", { name: /Previous/ }));
    await waitFor(async () => expect(await noteBox()).toHaveValue("Note aaaaaaaaaaa!"));
  });

  it("saves before the window closes", async () => {
    const user = userEvent.setup();
    const { db, lesson, items, repo } = await lessonWithVideos("aaaaaaaaaaa");
    renderApp(watchPath(lesson.id, items[0].id), db);

    await user.type(await noteBox(), "?");
    await runBeforeClose();
    expect((await repo.get(items[0].id))?.noteMarkdown).toBe("Note aaaaaaaaaaa?");
  });

  it("says so when the note can't be saved, and tries again on the next change", async () => {
    const user = userEvent.setup();
    const { db, lesson, items, repo } = await lessonWithVideos("aaaaaaaaaaa");
    const execute = db.execute.bind(db);
    let failing = true;
    db.execute = async (sql, params) => {
      if (failing && sql.includes("note_markdown")) throw new Error("disk full");
      return execute(sql, params);
    };
    renderApp(watchPath(lesson.id, items[0].id), db);

    await user.type(await noteBox(), "x");
    await runBeforeClose();
    await waitFor(() => expect(status()).toHaveTextContent("Couldn't save"));
    expect(await screen.findByText(/Couldn't save the note: Error: disk full/)).toBeInTheDocument();

    failing = false;
    await user.type(await noteBox(), "y");
    await runBeforeClose();
    expect((await repo.get(items[0].id))?.noteMarkdown).toBe("Note aaaaaaaaaaaxy");
    await waitFor(() => expect(status()).toHaveTextContent("Saved"));
  });
});
