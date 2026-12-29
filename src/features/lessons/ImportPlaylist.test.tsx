import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { lessonItemsRepo } from "@/data/lessonItems";
import { lessonsRepo } from "@/data/lessons";
import { youtubeAccount, type Playlist } from "@/lib/youtubeAccount";
import { renderApp } from "@/test/renderApp";

const ID = "PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf";

const course: Playlist = {
  id: ID,
  title: "Rust course",
  channel: "Teacher",
  videos: [1, 2, 3].map((n) => ({ videoId: `video00000${n}`, title: `Part ${n}`, channel: "T" })),
  skipped: 1,
};

function connect() {
  vi.mocked(youtubeAccount.status).mockResolvedValue({ clientSet: true, connected: true });
}

async function openDialog() {
  const user = userEvent.setup();
  const app = renderApp("/lessons");
  await user.click(await screen.findByRole("button", { name: "Import playlist" }));
  return { user, ...app, dialog: await screen.findByRole("dialog") };
}

describe("Import playlist", () => {
  it("asks to connect YouTube first", async () => {
    const { dialog } = await openDialog();
    expect(await within(dialog).findByText(/Connect your YouTube account first/)).toBeVisible();
    expect(within(dialog).getByRole("link", { name: "Settings → YouTube" })).toHaveAttribute(
      "href",
      "/settings",
    );
  });

  it("imports a pasted playlist link as a lesson and opens it", async () => {
    connect();
    vi.mocked(youtubeAccount.playlist).mockResolvedValueOnce(course);
    const { user, dialog, router, db } = await openDialog();

    await user.type(
      await within(dialog).findByLabelText("Playlist link"),
      `https://www.youtube.com/watch?v=abc&list=${ID}`,
    );
    await user.click(within(dialog).getByRole("button", { name: "Import" }));

    expect(await screen.findByRole("heading", { name: "Rust course" })).toBeInTheDocument();
    expect(youtubeAccount.playlist).toHaveBeenCalledWith(ID);
    expect(router.state.location.pathname).toMatch(/^\/lessons\/[0-9a-f-]{36}$/);
    expect(
      await screen.findByText(/Imported “Rust course” with 3 videos \(1 video left out/),
    ).toBeInTheDocument();
    const [lesson] = await lessonsRepo(db).list();
    const items = await lessonItemsRepo(db).listByLesson(lesson.id);
    expect(items.map((i) => i.videoTitle)).toEqual(["Part 1", "Part 2", "Part 3"]);
  });

  it("imports one of my playlists", async () => {
    connect();
    vi.mocked(youtubeAccount.playlists).mockResolvedValueOnce([
      { id: ID, title: "Rust course", videoCount: 3 },
    ]);
    vi.mocked(youtubeAccount.playlist).mockResolvedValueOnce(course);
    const { user, dialog } = await openDialog();

    const mine = await within(dialog).findByRole("region", { name: "Your playlists" });
    expect(within(mine).getByText("3 videos")).toBeInTheDocument();
    await user.click(within(mine).getByRole("button", { name: "Import Rust course" }));

    expect(await screen.findByRole("heading", { name: "Rust course" })).toBeInTheDocument();
  });

  it("says what is wrong with a link or a playlist", async () => {
    connect();
    const { user, dialog } = await openDialog();
    const input = await within(dialog).findByLabelText("Playlist link");

    await user.type(input, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await user.click(within(dialog).getByRole("button", { name: "Import" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("not a YouTube playlist link");

    await user.clear(input);
    await user.type(input, ID);
    await user.click(within(dialog).getByRole("button", { name: "Import" }));
    await waitFor(() =>
      expect(within(dialog).getByRole("alert")).toHaveTextContent("doesn't exist"),
    );
  });
});
