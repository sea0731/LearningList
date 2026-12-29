import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { lessonsRepo } from "@/data/lessons";
import { lessonItemsRepo } from "@/data/lessonItems";
import { settingsRepo } from "@/data/settings";
import { localDay, studyLogRepo } from "@/data/studyLog";
import { watchPath } from "@/features/watch/paths";
import { aiCommands, type AskEvent } from "@/lib/aiCommands";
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

const answering = (text: string) => (_request: unknown, onEvent: (e: AskEvent) => void) => {
  onEvent({ kind: "text", text });
  return Promise.resolve({
    finishReason: "STOP",
    inputTokens: null,
    outputTokens: null,
    cancelled: false,
  });
};

async function openChat({ keySet = true, db = createMemoryDb() } = {}) {
  const user = userEvent.setup();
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
  const view = renderApp(watchPath(lesson.id, first.id), db);
  await user.click(await screen.findByRole("button", { name: /Ask AI/ }));
  const chat = within(await screen.findByRole("region", { name: "Chat" }));
  return { user, chat, db, view, lesson, first };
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
    await user.click(chat.getByRole("button", { name: "Ask" }));
    await chat.findByText("Answer");
    await user.type(chat.getByRole("textbox", { name: "Question" }), "Second");
    await user.click(chat.getByRole("button", { name: "Ask" }));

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
    expect(chat.getByText("Hello?", { selector: "li" })).toBeInTheDocument();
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

  it("saves the chat: it is there again after reopening the video", async () => {
    vi.mocked(aiCommands.ask).mockImplementationOnce(answering("Saved answer"));
    const { user, chat, db, view } = await openChat();
    await user.type(chat.getByRole("textbox", { name: "Question" }), "Remember me");
    await user.keyboard("{Enter}");
    await chat.findByText("Saved answer");
    // Asking counts as a question in today's study log
    await waitFor(async () =>
      expect((await studyLogRepo(db).onDay(localDay()))[0]).toMatchObject({ questions: 1 }),
    );
    view.unmount();

    // Same database, the video opened again
    const user2 = userEvent.setup();
    const lesson = (await lessonsRepo(db).list())[0];
    const [first] = await lessonItemsRepo(db).listByLesson(lesson.id);
    renderApp(watchPath(lesson.id, first.id), db);
    await user2.click(await screen.findByRole("button", { name: /Ask AI/ }));
    const again = within(await screen.findByRole("region", { name: "Chat" }));
    expect(await again.findByText("Saved answer")).toBeInTheDocument();
    expect(again.getByText("Remember me", { selector: "li" })).toBeInTheDocument();
    // Without a key (the default fake), saved chats can still be read
    expect(again.getByRole("link", { name: /Settings/ })).toBeInTheDocument();
    expect(again.getByRole("combobox", { name: "Earlier chats" })).toHaveDisplayValue(
      "Remember me",
    );

    // New chat starts empty; the earlier one can be picked again
    await user2.click(again.getByRole("button", { name: /New chat/ }));
    expect(again.queryByText("Saved answer")).toBeNull();
    await user2.selectOptions(
      again.getByRole("combobox", { name: "Earlier chats" }),
      "Remember me",
    );
    expect(await again.findByText("Saved answer")).toBeInTheDocument();
  });

  it("adds an answer to the note under Questions", async () => {
    vi.mocked(aiCommands.ask).mockImplementationOnce(answering("Ownership means one owner."));
    const { user, chat } = await openChat();
    await screen.findByRole("textbox", { name: "Note" });
    await user.type(chat.getByRole("textbox", { name: "Question" }), "What is ownership?");
    await user.keyboard("{Enter}");
    await chat.findByText("Ownership means one owner.");

    await user.click(chat.getByRole("button", { name: /Add to note/ }));
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue(
      "Moves happen at [02:10].\n\n## Questions\n\n**Q: What is ownership?**\n\nOwnership means one owner.\n",
    );
  });

  it("has quick actions; Explain this part uses the player's time", async () => {
    vi.mocked(aiCommands.ask).mockImplementation(answering("ok"));
    const { user, chat } = await openChat();

    await user.click(chat.getByRole("button", { name: "Explain this part" }));
    await waitFor(() => expect(aiCommands.ask).toHaveBeenCalledTimes(1));
    expect(vi.mocked(aiCommands.ask).mock.calls[0][0].messages.at(-1)?.text).toContain("[01:15]");
    await chat.findByText("ok");

    await user.click(chat.getByRole("button", { name: "Quiz me" }));
    await waitFor(() => expect(aiCommands.ask).toHaveBeenCalledTimes(2));
    expect(vi.mocked(aiCommands.ask).mock.calls[1][0].messages.at(-1)?.text).toMatch(/^Quiz me/);
    vi.mocked(aiCommands.ask).mockReset();
  });

  it("asks about the video by sending its YouTube link, only for that question", async () => {
    vi.mocked(aiCommands.ask).mockImplementation(answering("It shows code."));
    const { user, chat } = await openChat();

    await user.click(chat.getByRole("button", { name: /Ask about the video/ }));
    await waitFor(() => expect(aiCommands.ask).toHaveBeenCalledTimes(1));
    const [request] = vi.mocked(aiCommands.ask).mock.calls[0];
    expect(request.messages.at(-1)?.videoUrl).toBe("https://www.youtube.com/watch?v=aaaaaaaaaaa");
    expect(request.system).toContain("watch it to answer");
    expect(await chat.findByText("with the video")).toBeInTheDocument();
    await chat.findByText("It shows code.");

    await user.type(chat.getByRole("textbox", { name: "Question" }), "And then?");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(aiCommands.ask).toHaveBeenCalledTimes(2));
    const [next] = vi.mocked(aiCommands.ask).mock.calls[1];
    expect(next.messages.every((m) => m.videoUrl === undefined)).toBe(true);
    vi.mocked(aiCommands.ask).mockReset();
  });
});
