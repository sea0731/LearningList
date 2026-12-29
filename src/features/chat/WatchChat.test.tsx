import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { lessonsRepo } from "@/data/lessons";
import { lessonItemsRepo } from "@/data/lessonItems";
import { settingsRepo } from "@/data/settings";
import { watchPath } from "@/features/watch/paths";
import { aiCommands } from "@/lib/aiCommands";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";

const fakePlayer = vi.hoisted(() => ({
  cueVideoById: vi.fn(),
  destroy: vi.fn(),
  getCurrentTime: vi.fn(() => 75),
  seekTo: vi.fn(),
  playVideo: vi.fn(),
}));

vi.mock(import("@/lib/youtube/iframeApi"), async (importOriginal) => ({
  ...(await importOriginal()),
  createPlayer: vi.fn(async () => fakePlayer as unknown as YT.Player),
}));

async function openChat({ keySet = true } = {}) {
  const user = userEvent.setup();
  const db = createMemoryDb();
  const lesson = await lessonsRepo(db).create({ title: "Rust", description: "" });
  const items = lessonItemsRepo(db);
  const first = await items.add({
    lessonId: lesson.id,
    youtubeVideoId: "aaaaaaaaaaa",
    videoTitle: "Ownership",
    channel: "Chan",
    metaFetched: true,
    noteMarkdown: "Moves happen at [02:10].",
  });
  await items.add({
    lessonId: lesson.id,
    youtubeVideoId: "bbbbbbbbbbb",
    videoTitle: "Borrowing",
    channel: "Chan",
    metaFetched: true,
    noteMarkdown: "References borrow.",
  });
  await settingsRepo(db).set("aiModel", "gemini-x-flash");
  vi.mocked(aiCommands.keyStatus).mockResolvedValueOnce(
    keySet ? { set: true, last4: "abcd" } : { set: false, last4: null },
  );
  renderApp(watchPath(lesson.id, first.id), db);
  await user.click(await screen.findByRole("button", { name: /Ask AI/ }));
  const chat = within(await screen.findByRole("region", { name: "Chat" }));
  return { user, chat };
}

// The answers are shown with the editor's Markdown code; load it once up front (slow on CI)
beforeAll(() => import("./ChatMarkdown"), 30_000);

describe("Chat on the watch page", () => {
  it("streams an answer that uses the note; its timestamps jump the video", async () => {
    vi.mocked(aiCommands.ask).mockImplementationOnce((_request, onEvent) => {
      onEvent({ kind: "text", text: "It is about **ownership**. " });
      onEvent({ kind: "text", text: "See [02:10]." });
      return Promise.resolve({
        finishReason: "STOP",
        inputTokens: 1,
        outputTokens: 1,
        cancelled: false,
      });
    });
    const { user, chat } = await openChat();

    await user.type(chat.getByRole("textbox", { name: "Question" }), "What is this video about?");
    await user.keyboard("{Enter}");

    await waitFor(() => expect(aiCommands.ask).toHaveBeenCalled());
    const [request] = vi.mocked(aiCommands.ask).mock.calls[0];
    expect(request.model).toBe("gemini-x-flash");
    expect(request.messages).toEqual([{ role: "user", text: "What is this video about?" }]);
    expect(request.system).toContain("Moves happen at [02:10].");
    expect(request.system).toContain("The player is at [01:15]");
    expect(request.system).not.toContain("References borrow.");

    expect(await chat.findByText("ownership")).toBeInTheDocument();
    await user.click(await chat.findByRole("link", { name: "[02:10]" }));
    expect(fakePlayer.seekTo).toHaveBeenCalledWith(130, true);
    expect(chat.getByRole("textbox", { name: "Question" })).toHaveValue("");
  });

  it("reads every note with Whole lesson, and sends the chat so far", async () => {
    vi.mocked(aiCommands.ask).mockImplementation((_request, onEvent) => {
      onEvent({ kind: "text", text: "Answer" });
      return Promise.resolve({
        finishReason: "STOP",
        inputTokens: null,
        outputTokens: null,
        cancelled: false,
      });
    });
    const { user, chat } = await openChat();

    await user.click(chat.getByRole("radio", { name: "Whole lesson" }));
    await user.type(chat.getByRole("textbox", { name: "Question" }), "First");
    await user.click(chat.getByRole("button", { name: /Ask/ }));
    await chat.findByText("Answer");
    await user.type(chat.getByRole("textbox", { name: "Question" }), "Second");
    await user.click(chat.getByRole("button", { name: /Ask/ }));

    await waitFor(() => expect(aiCommands.ask).toHaveBeenCalledTimes(2));
    const [request] = vi.mocked(aiCommands.ask).mock.calls[1];
    expect(request.system).toContain("References borrow.");
    expect(request.messages).toEqual([
      { role: "user", text: "First" },
      { role: "assistant", text: "Answer" },
      { role: "user", text: "Second" },
    ]);
    vi.mocked(aiCommands.ask).mockReset();
  });

  it("says when the daily limit is used up and keeps the chat readable", async () => {
    vi.mocked(aiCommands.ask).mockRejectedValueOnce({
      kind: "rateLimited",
      daily: true,
      retryAfterSecs: null,
      message: "Quota exceeded",
    });
    const { user, chat } = await openChat();

    await user.type(chat.getByRole("textbox", { name: "Question" }), "Hello?");
    await user.keyboard("{Enter}");

    expect(await chat.findByRole("alert")).toHaveTextContent("free daily limit");
    expect(chat.getByText("Hello?")).toBeInTheDocument();
    expect(chat.getByRole("textbox", { name: "Question" })).toBeEnabled();
  });

  it("links to Settings when there is no key", async () => {
    const { chat } = await openChat({ keySet: false });

    expect(await chat.findByRole("link", { name: /Settings/ })).toHaveAttribute(
      "href",
      "/settings",
    );
    expect(chat.getByRole("textbox", { name: "Question" })).toBeDisabled();
  });

  it("closes and opens again with its answers", async () => {
    vi.mocked(aiCommands.ask).mockImplementationOnce((_request, onEvent) => {
      onEvent({ kind: "text", text: "Kept answer" });
      return Promise.resolve({
        finishReason: "STOP",
        inputTokens: null,
        outputTokens: null,
        cancelled: false,
      });
    });
    const { user, chat } = await openChat();
    await user.type(chat.getByRole("textbox", { name: "Question" }), "Q");
    await user.keyboard("{Enter}");
    await chat.findByText("Kept answer");

    await user.click(chat.getByRole("button", { name: "Close chat" }));
    expect(screen.getByRole("button", { name: /Ask AI/ })).toHaveAttribute("aria-pressed", "false");
    await user.click(screen.getByRole("button", { name: /Ask AI/ }));
    expect(chat.getByText("Kept answer")).toBeInTheDocument();
  });
});
