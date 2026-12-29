import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { createData } from "@/data/data";
import { localDay } from "@/data/studyLog";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";
import { addDays, shortDate } from "./calendarMath";
import { applySchedule } from "./schedule";

const today = localDay();
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

/** A lesson "Rust" with four videos, none done. */
async function lesson() {
  const db = createMemoryDb();
  const data = createData(db);
  await data.settings.set("studyLogNotesFilled", "yes");
  const rust = await data.lessons.create({ title: "Rust" });
  for (const title of ["One", "Two", "Three", "Four"])
    await data.items.add({
      lessonId: rust.id,
      youtubeVideoId: title.padEnd(11, "x"),
      videoTitle: title,
      metaFetched: true,
      noteMarkdown: "",
    });
  return { db, data, rust };
}

describe("Plan a whole lesson", () => {
  it("spreads the videos over the study days, with a preview first", async () => {
    const user = userEvent.setup();
    const { db, rust } = await lesson();
    renderApp(`/lessons/${rust.id}`, db);

    await user.click(await screen.findByRole("button", { name: /Plan this lesson/ }));
    const dialog = await screen.findByRole("dialog");
    // Every day of the week, so the dates don't depend on today
    await user.click(within(dialog).getByRole("button", { name: "Sat" }));
    await user.click(within(dialog).getByRole("button", { name: "Sun" }));
    const preview = within(dialog).getByRole("group", { name: "Preview" });
    expect(
      await within(preview).findByText(
        `4 videos on 2 study days: ${shortDate(today)} → ${shortDate(addDays(today, 1))}`,
      ),
    ).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText("Videos per day"));
    await user.type(within(dialog).getByLabelText("Videos per day"), "1");
    expect(within(preview).getByText(/^4 videos on 4 study days/)).toBeInTheDocument();
    expect(within(preview).getAllByRole("listitem")[0]).toHaveTextContent("One");

    await user.click(within(dialog).getByRole("button", { name: "Save plan" }));
    expect(await screen.findByLabelText("Schedule")).toHaveTextContent(
      `Finish ${shortDate(addDays(today, 3))} · on track`,
    );
  });

  it("shows how far behind, plans again, and stops", async () => {
    const user = userEvent.setup();
    const { db, data, rust } = await lesson();
    const rule = { startDay: addDays(today, -2), weekdays: EVERY_DAY, perDay: 1 };
    await applySchedule(data, rust.id, rule, rule.startDay);

    // The lesson card
    const lessons = renderApp("/lessons", db);
    const card = within(await screen.findByRole("list", { name: "Lessons" })).getByRole("listitem");
    expect(await within(card).findByLabelText("Schedule")).toHaveTextContent("2 days behind");
    lessons.unmount();

    renderApp(`/lessons/${rust.id}`, db);
    expect(await screen.findByLabelText("Schedule")).toHaveTextContent(
      `Finish ${shortDate(addDays(today, 1))} · 2 days behind`,
    );
    await user.click(screen.getByRole("button", { name: "Re-plan" }));
    expect(await screen.findByText("on track")).toBeInTheDocument();
    expect(screen.getByLabelText("Schedule")).toHaveTextContent(
      `Finish ${shortDate(addDays(today, 3))}`,
    );
    expect(screen.queryByRole("button", { name: "Re-plan" })).toBeNull();

    await user.click(screen.getByRole("button", { name: /Plan this lesson/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Stop schedule" }));
    await expect.poll(() => screen.queryByLabelText("Schedule")).toBeNull();
    expect(await data.plans.ofLesson(rust.id)).toEqual([]);
  });
});
