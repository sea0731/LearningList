import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { createData } from "@/data/data";
import { localDay } from "@/data/studyLog";
import { watchPath } from "@/features/watch/paths";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";
import { addDays } from "./calendarMath";

const today = localDay();
const yesterday = addDays(today, -1);

/** Today: 20 minutes of "Ownership", finished; yesterday: the note of "Borrowing" edited. */
async function studied() {
  const db = createMemoryDb();
  const data = createData(db);
  // The one-time fill-in from notes would add today's notes too
  await data.settings.set("studyLogNotesFilled", "yes");
  const lesson = await data.lessons.create({ title: "Rust" });
  const add = (id: string, title: string) =>
    data.items.add({
      lessonId: lesson.id,
      youtubeVideoId: id,
      videoTitle: title,
      metaFetched: true,
      noteMarkdown: "",
    });
  const ownership = await add("aaaaaaaaaaa", "Ownership");
  const borrowing = await add("bbbbbbbbbbb", "Borrowing");
  await data.studyLog.addWatch(ownership.id, 20 * 60, today);
  await data.items.setDone(ownership.id, true, today);
  await data.studyLog.addNoteEdit(borrowing.id, yesterday);
  await data.studyLog.addQuestion(borrowing.id, yesterday);
  return { db, lesson, ownership };
}

describe("Calendar page", () => {
  it("is in the side bar", async () => {
    const user = userEvent.setup();
    const { router } = renderApp("/lessons");
    const nav = screen.getByRole("navigation", { name: "Main" });
    await user.click(within(nav).getByRole("link", { name: /Calendar/ }));
    expect(router.state.location.pathname).toBe("/calendar");
    expect(await screen.findByRole("heading", { name: "Calendar" })).toBeInTheDocument();
    expect(await screen.findByText("Nothing studied yet today.")).toBeInTheDocument();
    expect(screen.getByLabelText("Streak")).toHaveTextContent("No streak yet");
  });

  it("colors the days studied and lists what was done today", async () => {
    const user = userEvent.setup();
    const { db, lesson, ownership } = await studied();
    const { router } = renderApp("/calendar", db);

    const month = screen.getByRole("region", { name: "Month" });
    const todayButton = await within(month).findByRole("button", { name: /: 20 min$/ });
    expect(todayButton).toHaveAttribute("aria-current", "date");
    expect(todayButton).toHaveAttribute("aria-pressed", "true");
    expect(todayButton.className).toMatch(/bg-emerald-300/);
    expect(await screen.findByLabelText("Streak")).toHaveTextContent("2 days in a row");
    const week = screen.getByRole("group", { name: "This week" });
    expect(week).toHaveTextContent("20 min");
    expect(week).toHaveTextContent("1 video finished");

    const day = screen.getByRole("region", { name: "Day" });
    expect(within(day).getByRole("heading", { level: 2 })).toHaveTextContent("Today");
    const videos = within(day).getByRole("list", { name: "Rust" });
    const link = within(videos).getByRole("link");
    expect(link).toHaveTextContent("Ownership");
    expect(link).toHaveTextContent("20 min watched · ✓ finished");

    await user.click(link);
    expect(router.state.location.pathname).toBe(watchPath(lesson.id, ownership.id));
  });

  it("shows another day, and goes back to today", async () => {
    const user = userEvent.setup();
    const { db } = await studied();
    const { router } = renderApp(`/calendar?day=${yesterday}`, db);

    const day = screen.getByRole("region", { name: "Day" });
    const link = await within(day).findByRole("link");
    expect(link).toHaveTextContent("Borrowing");
    expect(link).toHaveTextContent("1 note edit · 1 question");
    expect(within(day).getByRole("heading", { level: 2 })).not.toHaveTextContent("Today");

    // Other months, then back
    const month = screen.getByRole("region", { name: "Month" });
    const title = within(month).getByRole("heading", { level: 2 }).textContent;
    await user.click(screen.getByRole("button", { name: "Next month" }));
    await user.click(screen.getByRole("button", { name: "Next month" }));
    expect(within(month).getByRole("heading", { level: 2 })).not.toHaveTextContent(title!);
    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(router.state.location.search).toBe("");
    expect(await within(day).findByRole("link")).toHaveTextContent("Ownership");
    expect(within(month).getByRole("button", { pressed: true })).toHaveAttribute(
      "aria-current",
      "date",
    );
  });
});
