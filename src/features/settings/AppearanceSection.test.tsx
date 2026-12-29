import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { THEME_STORAGE_KEY } from "@/app/colorMode";
import { renderApp } from "@/test/renderApp";

afterEach(() => {
  localStorage.clear();
  document.documentElement.className = "";
});

describe("Appearance", () => {
  it("follows Windows by default and switches to dark and light", async () => {
    const user = userEvent.setup();
    renderApp("/settings");
    const themes = await screen.findByRole("radiogroup", { name: "Theme" });
    expect(within(themes).getByRole("radio", { name: "System" })).toBeChecked();

    await user.click(within(themes).getByRole("radio", { name: "Dark" }));
    await waitFor(() => expect(document.documentElement).toHaveClass("dark"));
    expect(within(themes).getByRole("radio", { name: "Dark" })).toBeChecked();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    await user.click(within(themes).getByRole("radio", { name: "Light" }));
    await waitFor(() => expect(document.documentElement).toHaveClass("light"));
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("keeps the choice after a restart", async () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    renderApp("/settings");
    expect(await screen.findByRole("radio", { name: "Dark" })).toBeChecked();
    await waitFor(() => expect(document.documentElement).toHaveClass("dark"));
  });
});
