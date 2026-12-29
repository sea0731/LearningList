import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { settingsRepo } from "@/data/settings";
import { aiCommands, type ModelInfo } from "@/lib/aiCommands";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";

const model = (id: string, displayName = id): ModelInfo => ({
  id,
  displayName,
  inputTokenLimit: null,
  outputTokenLimit: null,
});

const section = async () =>
  within((await screen.findByText("AI assistant")).closest("[data-slot=card]") as HTMLElement);

describe("Settings → AI assistant", () => {
  it("checks and saves a pasted key, then shows only its end", async () => {
    const user = userEvent.setup();
    renderApp("/settings");
    const card = await section();

    const input = await card.findByLabelText("Gemini API key");
    expect(input).toHaveAttribute("type", "password");
    await user.type(input, "AIza-my-key-abcd");
    await user.click(card.getByRole("button", { name: "Save key" }));

    expect(aiCommands.saveKey).toHaveBeenCalledWith("AIza-my-key-abcd");
    expect(await card.findByTestId("key-last4")).toHaveTextContent("…abcd");
    expect(card.queryByLabelText("Gemini API key")).toBeNull();
  });

  it("shows why a key was refused and keeps the form", async () => {
    const user = userEvent.setup();
    vi.mocked(aiCommands.saveKey).mockRejectedValueOnce({
      kind: "invalidKey",
      message: "API key not valid.",
    });
    renderApp("/settings");
    const card = await section();

    await user.type(await card.findByLabelText("Gemini API key"), "wrong");
    await user.click(card.getByRole("button", { name: "Save key" }));

    expect(await card.findByRole("alert")).toHaveTextContent(
      "Gemini didn't accept the key: API key not valid.",
    );
    expect(card.getByLabelText("Gemini API key")).toBeInTheDocument();
  });

  it("lists the models (Flash first) and remembers the choice", async () => {
    const user = userEvent.setup();
    vi.mocked(aiCommands.keyStatus).mockResolvedValueOnce({ set: true, last4: "wxyz" });
    vi.mocked(aiCommands.models).mockResolvedValueOnce([
      model("gemini-3.1-pro", "Gemini Pro"),
      model("gemini-3.1-flash", "Gemini Flash"),
    ]);
    const db = createMemoryDb();
    renderApp("/settings", db);
    const card = await section();

    const select = await card.findByLabelText("Model");
    expect(select).toHaveValue("gemini-3.1-flash");
    await user.selectOptions(select, "gemini-3.1-pro");
    await waitFor(async () => expect(await settingsRepo(db).get("aiModel")).toBe("gemini-3.1-pro"));
  });

  it("removes the key after asking", async () => {
    const user = userEvent.setup();
    vi.mocked(aiCommands.keyStatus).mockResolvedValueOnce({ set: true, last4: "wxyz" });
    renderApp("/settings");
    const card = await section();

    await user.click(await card.findByRole("button", { name: "Remove key" }));
    await user.click(await screen.findByRole("button", { name: "Remove key" }));
    // The dialog's button: the card's one is behind the dialog
    await waitFor(() => expect(aiCommands.removeKey).toHaveBeenCalled());
    expect(await card.findByLabelText("Gemini API key")).toBeInTheDocument();
  });
});
