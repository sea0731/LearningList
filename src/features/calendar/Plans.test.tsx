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

/** A lesson "Rust" with three videos, none done. */
async function lesson() {
  const db = createMemoryDb();
  const data = createData(db);
  await data.settings.set("studyLogNotesFilled", "yes");
  const rust = await data.lessons.create({ title: "Rust" });
  const videos = [];
  for (const [id, title] of [
    ["aaaaaaaaaaa", "Ownership"],
    ["bbbbbbbbbbb", "Borrowing"],
    ["ccccccccccc", "Lifetimes"],
  ])
    videos.push(
      await data.items.add({
        lessonId: rust.id,
        youtubeVideoId: id,
        videoTitle: title,
        metaFetched: true,
        noteMarkdown: "",
      }),
    );
  return { db, data, rust, videos };
}

describe("Study plans on the calendar", () => {
  it("plans the next videos for a day, and is done when they are", async () => {
    const user = userEvent.setup();
    const { db, data, videos } = await lesson();
    const tomorrow = addDays(today, 1);
    const view = renderApp(`/calendar?day=${tomorrow}`, db);

    const day = screen.getByRole("region", { name: "Day" });
    expect(await within(day).findByText("Nothing planned yet.")).toBeInTheDocument();
    await user.click(within(day).getByRole("button", { name: "Plan" }));
    const dialog = await screen.findByRole("dialog");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Lesson" }), "Rust");
    // The next two videos not done are picked
    expect(await within(dialog).findByRole("checkbox", { name: /Ownership/ })).toBeChecked();
    expect(within(dialog).getByRole("checkbox", { name: /Borrowing/ })).toBeChecked();
    expect(within(dialog).getByRole("checkbox", { name: /Lifetimes/ })).not.toBeChecked();
    await user.type(within(dialog).getByLabelText("Note (optional)"), "Chapter 4");
    await user.click(within(dialog).getByRole("button", { name: "Save plan" }));

    const plan = await within(day).findByRole("listitem", { name: "Plan: Rust" });
    expect(plan).toHaveTextContent("Planned");
    expect(plan).toHaveTextContent("0 / 2 done");
    expect(plan).toHaveTextContent("Chapter 4");
    const month = screen.getByRole("region", { name: "Month" });
    expect(within(month).getByRole("button", { pressed: true })).toHaveAccessibleName(/: 1 plan$/);

    // Finish both (today, before the plan's day) → the plan is done
    await data.items.setDone(videos[0].id, true);
    await data.items.setDone(videos[1].id, true);
    view.unmount();
    renderApp(`/calendar?day=${tomorrow}`, db);
    const again = await within(screen.getByRole("region", { name: "Day" })).findByRole("listitem", {
      name: "Plan: Rust",
    });
    expect(again).toHaveTextContent("Done");
    expect(again).toHaveTextContent("2 / 2 done");
  });

  it("can't plan a past day; a missed plan moves to today", async () => {
    const user = userEvent.setup();
    const { db, data, rust, videos } = await lesson();
    const yesterday = addDays(today, -1);
    await data.plans.create({ day: yesterday, lessonId: rust.id, itemIds: [videos[0].id] });
    renderApp(`/calendar?day=${yesterday}`, db);

    const day = screen.getByRole("region", { name: "Day" });
    const plan = await within(day).findByRole("listitem", { name: "Plan: Rust" });
    expect(plan).toHaveTextContent("Missed");
    expect(within(day).queryByRole("button", { name: "Plan" })).toBeNull();

    await user.click(within(plan).getByRole("button", { name: "Move to today" }));
    expect(await within(day).findByText("Nothing was planned.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(await within(day).findByRole("listitem", { name: "Plan: Rust" })).toHaveTextContent(
      "Planned",
    );

    await user.click(within(day).getByRole("button", { name: "Delete plan" }));
    expect(await within(day).findByText("Nothing planned yet.")).toBeInTheDocument();
  });
});

describe("Today on the Lessons page", () => {
  it("shows today's plan and continues with its next video", async () => {
    const user = userEvent.setup();
    const { db, data, rust, videos } = await lesson();
    await data.plans.create({
      day: today,
      lessonId: rust.id,
      itemIds: [videos[0].id, videos[1].id],
    });
    await data.items.setDone(videos[0].id, true);
    const { router } = renderApp("/lessons", db);

    const todayBox = await screen.findByRole("region", { name: "Today" });
    const plan = within(todayBox).getByRole("listitem", { name: "Today: Rust" });
    expect(plan).toHaveTextContent("1 / 2 done");
    expect(within(plan).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    await user.click(within(plan).getByRole("link", { name: /Borrowing/ }));
    expect(router.state.location.pathname).toBe(watchPath(rust.id, videos[1].id));
  });

  it("isn't there when nothing is planned today", async () => {
    const { db } = await lesson();
    renderApp("/lessons", db);
    expect(await screen.findByRole("list", { name: "Lessons" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Today" })).toBeNull();
  });
});
