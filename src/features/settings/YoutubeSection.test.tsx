import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { youtubeAccount } from "@/lib/youtubeAccount";
import { renderApp } from "@/test/renderApp";

const section = async () =>
  within((await screen.findByText("YouTube")).closest("[data-slot=card]") as HTMLElement);

describe("Settings → YouTube", () => {
  it("takes the OAuth client, then connects and shows the channel", async () => {
    const user = userEvent.setup();
    renderApp("/settings");
    const card = await section();

    await user.type(await card.findByLabelText("Client ID"), "1-x.apps.googleusercontent.com");
    await user.type(card.getByLabelText("Client secret"), "shh");
    expect(card.getByLabelText("Client secret")).toHaveAttribute("type", "password");
    await user.click(card.getByRole("button", { name: "Save client" }));
    expect(youtubeAccount.saveClient).toHaveBeenCalledWith("1-x.apps.googleusercontent.com", "shh");

    await user.click(await card.findByRole("button", { name: "Connect" }));
    expect(await card.findByTestId("youtube-account")).toHaveTextContent(
      "Connected as Sea's channel",
    );
  });

  it("says why the sign-in didn't work", async () => {
    const user = userEvent.setup();
    vi.mocked(youtubeAccount.status).mockResolvedValueOnce({ clientSet: true, connected: false });
    vi.mocked(youtubeAccount.connect).mockRejectedValueOnce({
      kind: "cancelled",
      message: "The sign-in was cancelled.",
    });
    renderApp("/settings");
    const card = await section();

    await user.click(await card.findByRole("button", { name: "Connect" }));
    expect(await card.findByRole("alert")).toHaveTextContent("The sign-in was cancelled.");
  });

  it("shows the channel when connected, and says when the connection ended", async () => {
    vi.mocked(youtubeAccount.status).mockResolvedValueOnce({ clientSet: true, connected: true });
    vi.mocked(youtubeAccount.channel).mockRejectedValueOnce({
      kind: "notConnected",
      message: "expired",
    });
    renderApp("/settings");
    const card = await section();
    expect(await card.findByRole("alert")).toHaveTextContent("7 days");
  });

  it("disconnects after asking", async () => {
    const user = userEvent.setup();
    vi.mocked(youtubeAccount.status).mockResolvedValueOnce({ clientSet: true, connected: true });
    renderApp("/settings");
    const card = await section();
    expect(await card.findByTestId("youtube-account")).toHaveTextContent("Sea's channel");

    await user.click(card.getByRole("button", { name: "Disconnect" }));
    await user.click(await screen.findByRole("button", { name: "Disconnect" }));
    await waitFor(() => expect(youtubeAccount.disconnect).toHaveBeenCalled());
    expect(await card.findByRole("button", { name: "Connect" })).toBeInTheDocument();
  });
});
