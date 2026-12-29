import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { hackmdCommands } from "@/lib/hackmdCommands";
import { renderApp } from "@/test/renderApp";

const section = async () =>
  within((await screen.findByText("HackMD")).closest("[data-slot=card]") as HTMLElement);

describe("Settings → HackMD", () => {
  it("checks a pasted token and shows the HackMD name", async () => {
    const user = userEvent.setup();
    renderApp("/settings");
    const card = await section();

    const input = await card.findByLabelText("HackMD API token");
    expect(input).toHaveAttribute("type", "password");
    await user.type(input, "my-token");
    await user.click(card.getByRole("button", { name: "Connect" }));

    expect(hackmdCommands.connect).toHaveBeenCalledWith("my-token");
    expect(await card.findByTestId("hackmd-account")).toHaveTextContent("Connected as Sea");
    expect(card.queryByLabelText("HackMD API token")).toBeNull();
  });

  it("shows why a token was refused", async () => {
    const user = userEvent.setup();
    vi.mocked(hackmdCommands.connect).mockRejectedValueOnce({
      kind: "invalidToken",
      message: "Unauthorized",
    });
    renderApp("/settings");
    const card = await section();

    await user.type(await card.findByLabelText("HackMD API token"), "wrong");
    await user.click(card.getByRole("button", { name: "Connect" }));

    expect(await card.findByRole("alert")).toHaveTextContent("didn't accept the token");
    expect(card.getByLabelText("HackMD API token")).toBeInTheDocument();
  });

  it("asks HackMD who is connected, and says when the token was revoked", async () => {
    vi.mocked(hackmdCommands.status).mockResolvedValueOnce({ connected: true });
    vi.mocked(hackmdCommands.me).mockRejectedValueOnce({
      kind: "invalidToken",
      message: "Unauthorized",
    });
    renderApp("/settings");
    const card = await section();

    expect(await card.findByRole("alert")).toHaveTextContent("wrong or revoked");
    expect(card.getByRole("button", { name: "Disconnect" })).toBeInTheDocument();
  });

  it("disconnects after asking", async () => {
    const user = userEvent.setup();
    vi.mocked(hackmdCommands.status).mockResolvedValueOnce({ connected: true });
    renderApp("/settings");
    const card = await section();
    expect(await card.findByTestId("hackmd-account")).toHaveTextContent("Connected as Sea");

    await user.click(card.getByRole("button", { name: "Disconnect" }));
    await user.click(await screen.findByRole("button", { name: "Disconnect" }));
    await waitFor(() => expect(hackmdCommands.disconnect).toHaveBeenCalled());
    expect(await card.findByLabelText("HackMD API token")).toBeInTheDocument();
  });
});
