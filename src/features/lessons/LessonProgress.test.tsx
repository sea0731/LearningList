import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createData } from "@/data/data";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";

async function lessons() {
  const db = createMemoryDb();
  const data = createData(db);
  const make = async (title: string, total: number, done: number) => {
    const lesson = await data.lessons.create({ title });
    for (let i = 0; i < total; i++) {
      const item = await data.items.add({
        lessonId: lesson.id,
        youtubeVideoId: `${title.slice(0, 1)}${i}`.padEnd(11, "x"),
        videoTitle: `${title} ${i + 1}`,
        metaFetched: true,
        noteMarkdown: "",
      });
      if (i < done) await data.items.setDone(item.id, true);
    }
    return lesson;
  };
  return {
    db,
    data,
    started: await make("Rust", 10, 3),
    finished: await make("Go", 2, 2),
    fresh: await make("Zig", 4, 0),
    empty: await make("Empty", 0, 0),
  };
}

const card = (title: string) =>
  screen.getByRole("link", { name: title }).closest("li") as HTMLElement;

describe("Lesson progress", () => {
  it("each lesson card shows a colored status and a progress bar", async () => {
    const { db } = await lessons();
    renderApp("/lessons", db);
    await screen.findByRole("link", { name: "Rust" });

    const rust = within(card("Rust"));
    expect(rust.getByText("In progress")).toBeInTheDocument();
    expect(rust.getByText("3 / 10 done · 30%")).toBeInTheDocument();
    expect(rust.getByRole("progressbar", { name: "Videos done" })).toHaveAttribute(
      "aria-valuenow",
      "3",
    );
    expect(card("Rust").querySelector("[data-status]")).toHaveAttribute(
      "data-status",
      "inProgress",
    );

    expect(within(card("Go")).getByText("Done")).toBeInTheDocument();
    expect(within(card("Zig")).getByText("Not started")).toBeInTheDocument();
    expect(within(card("Empty")).getByText("No videos")).toBeInTheDocument();
  });

  it("the lesson page shows the bar and colors done and started videos", async () => {
    const { db, data, started } = await lessons();
    const [, second] = await data.items.listByLesson(started.id);
    // Not started videos: 4th onward; one of them was watched halfway
    const fourth = (await data.items.listByLesson(started.id))[3];
    await data.items.savePosition(fourth.id, 120);
    renderApp(`/lessons/${started.id}`, db);

    expect(await screen.findByText("3 / 10 done · 30%")).toBeInTheDocument();
    const rows = within(screen.getByRole("list", { name: "Videos" })).getAllByRole("listitem");
    expect(rows[1]).toHaveClass("border-l-green-600");
    expect(rows[3]).toHaveClass("border-l-blue-500");
    expect(within(rows[3]).getByText("Continues at 02:00")).toBeInTheDocument();
    expect(rows[5]).toHaveClass("border-l-border");
    expect(second.done).toBe(true);
  });
});
