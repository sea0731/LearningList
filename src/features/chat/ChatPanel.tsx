import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Link } from "react-router";
import { FilmIcon, NotebookPenIcon, PlusIcon, SendIcon, SquareIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/app/DataProvider";
import { Button } from "@/components/ui/button";
import type { ChatThread } from "@/data/chats";
import type { Lesson } from "@/data/lessons";
import type { LessonItem } from "@/data/lessonItems";
import { aiCommands } from "@/lib/aiCommands";
import { describeAiError, isAiError, sortModels } from "@/lib/aiErrors";
import { cn } from "@/lib/utils";
import { youtubeWatchUrl } from "@/lib/youtube/videoId";
import { savesDone } from "@/features/watch/saveQueue";
import { timestampText } from "@/features/watch/timestamps";
import { history, type ChatEntry } from "./chatHistory";
import { buildSystemPrompt, type ChatScope } from "./systemPrompt";

// Shares the Markdown code with the note editor, which is usually loaded already
const ChatMarkdown = lazy(() =>
  import("./ChatMarkdown").then((m) => ({ default: m.ChatMarkdown })),
);

/** Asked with the video when the question box is empty. */
const VIDEO_QUESTION = "What is this video about? Summarize it with timestamps for the main parts.";

export interface ChatPanelProps {
  lesson: Lesson;
  item: LessonItem;
  getTime: () => number;
  onSeek: (seconds: number) => void;
  onClose: () => void;
  /** Puts a question and its answer in the note; false if the note isn't ready */
  onAddToNote: (question: string, answer: string) => boolean;
}

interface Ask {
  text: string;
  withVideo?: boolean;
}

/** Ask the AI about the open video (its note) or the whole lesson. Chats are saved per video. */
export function ChatPanel({ lesson, item, getTime, onSeek, onClose, onAddToNote }: ChatPanelProps) {
  const { items, settings, chats, studyLog } = useData();
  const [keySet, setKeySet] = useState<boolean | null>(null);
  const [scope, setScope] = useState<ChatScope>("video");
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [question, setQuestion] = useState("");
  const [running, setRunning] = useState(false);
  const runningId = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    aiCommands
      .keyStatus()
      .then((s) => setKeySet(s.set))
      .catch(() => setKeySet(false));
  }, []);

  // The video's chats; the most recent one is shown again
  useEffect(() => {
    let current = true;
    void (async () => {
      const list = await chats.listByItem(item.id);
      if (!current) return;
      setThreads(list);
      if (list[0]) await open(list[0].id, () => current);
    })().catch((e: unknown) => toast.error(`Couldn't load the chats: ${String(e)}`));
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per video
  }, [chats, item.id]);

  // Stop the answer when the panel goes away
  useEffect(
    () => () => {
      if (runningId.current) void aiCommands.cancel(runningId.current);
    },
    [],
  );

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [entries]);

  async function open(id: string, stillWanted: () => boolean = () => true) {
    const messages = await chats.messages(id);
    if (!stillWanted()) return;
    setThreadId(id);
    setEntries(messages.map((m) => ({ id: m.id, role: m.role, text: m.content })));
  }

  function newChat() {
    setThreadId(null);
    setEntries([]);
  }

  async function chosenModel(): Promise<string> {
    const saved = await settings.get("aiModel");
    if (saved) return saved;
    const [first] = sortModels(await aiCommands.models());
    if (!first) throw new Error("Gemini lists no models for this key.");
    return first.id;
  }

  function updateAnswer(id: string, change: (e: ChatEntry) => ChatEntry) {
    setEntries((list) => list.map((e) => (e.id === id ? change(e) : e)));
  }

  /** The open chat, created with the first question. */
  async function thread(firstQuestion: string): Promise<string> {
    if (threadId) return threadId;
    const created = await chats.create({
      lessonId: lesson.id,
      itemId: item.id,
      title: firstQuestion,
    });
    setThreadId(created.id);
    setThreads((list) => [created, ...list]);
    return created.id;
  }

  async function ask({ text, withVideo }: Ask) {
    if (running || keySet === false) return;
    const requestId = crypto.randomUUID();
    const answerId = crypto.randomUUID();
    const before = history(entries);
    setEntries((list) => [
      ...list,
      { id: crypto.randomUUID(), role: "user", text, withVideo },
      { id: answerId, role: "assistant", text: "" },
    ]);
    setQuestion("");
    setRunning(true);
    runningId.current = requestId;
    let answer = "";
    let savedIn: string | null = null;
    try {
      const time = getTime();
      savedIn = await thread(text);
      await chats.addMessage(savedIn, "user", text);
      void studyLog.addQuestion(item.id).catch(() => {});
      // The notes as saved, including what was typed a moment ago
      await savesDone(item.id);
      const [model, list] = await Promise.all([chosenModel(), items.listByLesson(lesson.id)]);
      const system = buildSystemPrompt({
        scope,
        lesson,
        items: list,
        currentId: item.id,
        currentTime: time,
        withVideo,
      });
      const done = await aiCommands.ask(
        {
          requestId,
          model,
          system,
          messages: [
            ...before,
            {
              role: "user",
              text,
              ...(withVideo ? { videoUrl: youtubeWatchUrl(item.youtubeVideoId) } : {}),
            },
          ],
        },
        (event) => {
          if (event.kind === "text") answer += event.text;
          updateAnswer(answerId, (e) =>
            event.kind === "text"
              ? { ...e, text: e.text + event.text, note: undefined }
              : { ...e, note: `Gemini is busy, trying again in ${event.afterSecs} s…` },
          );
        },
      );
      updateAnswer(answerId, (e) => ({
        ...e,
        note: done.cancelled
          ? "Stopped."
          : done.finishReason === "MAX_TOKENS"
            ? "The answer was cut short (too long)."
            : undefined,
      }));
    } catch (err) {
      if (isAiError(err) && err.kind === "noKey") setKeySet(false);
      updateAnswer(answerId, (e) => ({ ...e, note: undefined, error: describeAiError(err) }));
    } finally {
      runningId.current = null;
      setRunning(false);
    }
    // What arrived is kept, also when the answer stopped early
    if (savedIn && answer.trim()) {
      await chats
        .addMessage(savedIn, "assistant", answer)
        .catch((e: unknown) => toast.error(`Couldn't save the answer: ${String(e)}`));
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const text = question.trim();
    if (text) void ask({ text });
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends; Shift+Enter makes a new line
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) onSubmit(e);
  }

  const quickActions: { label: string; question: () => Ask }[] = [
    {
      label: "Explain this part",
      question: () => ({
        text: `Explain what this video covers around ${timestampText(getTime())}, using my note.`,
      }),
    },
    {
      label: "Quiz me",
      question: () => ({
        text: "Quiz me: ask 3 short questions on this material, one at a time. Wait for my answer before the next one.",
      }),
    },
    {
      label: "Summarize my note",
      question: () => ({ text: "Summarize my note in a few bullet points." }),
    },
  ];

  function addToNote(answerIndex: number) {
    const answer = entries[answerIndex];
    const asked = entries[answerIndex - 1];
    const ok = onAddToNote(asked?.role === "user" ? asked.text : "", answer.text);
    if (ok) toast.success("Added to the note under Questions");
    else toast.error("The note isn't loaded yet. Try again in a moment.");
  }

  const disabled = running || keySet === false;

  return (
    <div className="flex h-full min-h-96 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-1.5">
        <select
          aria-label="Earlier chats"
          className="border-input bg-background h-7 min-w-0 flex-1 truncate rounded-md border px-1 text-sm"
          value={threadId ?? ""}
          disabled={running}
          onChange={(e) => (e.target.value ? void open(e.target.value) : newChat())}
        >
          <option value="">New chat</option>
          {threads.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title || "Chat"}
            </option>
          ))}
        </select>
        <Button
          variant="ghost"
          size="sm"
          className="h-7"
          disabled={running || threadId === null}
          onClick={newChat}
        >
          <PlusIcon /> New chat
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label="Close chat"
          onClick={onClose}
        >
          <XIcon />
        </Button>
      </div>

      <div className="flex shrink-0 items-center gap-2 px-3 pt-2">
        <span className="text-muted-foreground text-xs">The AI reads:</span>
        <div
          role="radiogroup"
          aria-label="What the AI reads"
          className="flex rounded-md border p-0.5"
        >
          {(
            [
              ["video", "This video"],
              ["lesson", "Whole lesson"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={scope === value}
              onClick={() => setScope(value)}
              className={cn(
                "rounded px-2 py-0.5 text-xs",
                scope === value ? "bg-primary text-primary-foreground" : "text-muted-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-3" aria-live="polite">
        {keySet === false && (
          <p className="text-muted-foreground mb-3 text-sm">
            To ask questions, add a free Gemini API key in{" "}
            <Link to="/settings" className="text-foreground underline">
              Settings → AI assistant
            </Link>
            .
          </p>
        )}
        {entries.length === 0 ? (
          keySet !== false && (
            <p className="text-muted-foreground text-sm">
              Ask about what you&apos;re learning, e.g. “What is this video about?”. The AI reads{" "}
              {scope === "video" ? "this video's note" : "the notes of every video in the lesson"},
              not the video itself (unless you use <em>Ask about the video</em>).
            </p>
          )
        ) : (
          <ol className="flex flex-col gap-3">
            {entries.map((entry, n) => (
              <li
                key={entry.id}
                data-role={entry.role}
                className={cn(
                  "text-sm",
                  entry.role === "user" &&
                    "bg-muted self-end rounded-lg px-3 py-2 whitespace-pre-wrap",
                )}
              >
                {entry.role === "user" ? (
                  <>
                    {entry.withVideo && (
                      <span className="text-muted-foreground mb-1 flex items-center gap-1 text-xs">
                        <FilmIcon className="size-3" /> with the video
                      </span>
                    )}
                    {entry.text}
                  </>
                ) : (
                  <div className="flex flex-col gap-1">
                    {entry.text && (
                      <Suspense fallback={<p className="whitespace-pre-wrap">{entry.text}</p>}>
                        <ChatMarkdown text={entry.text} onSeek={onSeek} />
                      </Suspense>
                    )}
                    {!entry.text && !entry.error && !entry.note && (
                      <p className="text-muted-foreground">Thinking…</p>
                    )}
                    {entry.note && <p className="text-muted-foreground text-xs">{entry.note}</p>}
                    {entry.error && (
                      <p role="alert" className="text-destructive">
                        {entry.error}
                      </p>
                    )}
                    {entry.text && !(running && n === entries.length - 1) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 self-start"
                        onClick={() => addToNote(n)}
                      >
                        <NotebookPenIcon /> Add to note
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
        <div ref={endRef} />
      </div>

      <div className="flex shrink-0 flex-wrap gap-1 px-2 pt-2">
        {quickActions.map((action) => (
          <Button
            key={action.label}
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            disabled={disabled}
            onClick={() => void ask(action.question())}
          >
            {action.label}
          </Button>
        ))}
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs"
          disabled={disabled}
          title="Gemini watches the YouTube video itself (public videos only). This uses a lot of the free daily quota (about 8 hours of video a day)."
          onClick={() => void ask({ text: question.trim() || VIDEO_QUESTION, withVideo: true })}
        >
          <FilmIcon /> Ask about the video
        </Button>
      </div>

      <form onSubmit={onSubmit} className="flex shrink-0 items-end gap-2 p-2">
        <textarea
          aria-label="Question"
          rows={2}
          className="border-input bg-background min-h-9 flex-1 resize-none rounded-md border px-2 py-1.5 text-sm"
          placeholder="Ask a question… (Enter sends, Shift+Enter: new line)"
          value={question}
          disabled={keySet === false}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={onKeyDown}
        />
        {running ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => runningId.current && void aiCommands.cancel(runningId.current)}
          >
            <SquareIcon /> Stop
          </Button>
        ) : (
          <Button type="submit" disabled={!question.trim() || keySet === false}>
            <SendIcon /> Ask
          </Button>
        )}
      </form>
    </div>
  );
}
