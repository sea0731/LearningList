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
import { SendIcon, SquareIcon, XIcon } from "lucide-react";
import { useData } from "@/app/DataProvider";
import { Button } from "@/components/ui/button";
import type { Lesson } from "@/data/lessons";
import type { LessonItem } from "@/data/lessonItems";
import { aiCommands } from "@/lib/aiCommands";
import { describeAiError, isAiError, sortModels } from "@/lib/aiErrors";
import { cn } from "@/lib/utils";
import { savesDone } from "@/features/watch/saveQueue";
import { history, type ChatEntry } from "./chatHistory";
import { buildSystemPrompt, type ChatScope } from "./systemPrompt";

// Shares the Markdown code with the note editor, which is usually loaded already
const ChatMarkdown = lazy(() =>
  import("./ChatMarkdown").then((m) => ({ default: m.ChatMarkdown })),
);

export interface ChatPanelProps {
  lesson: Lesson;
  item: LessonItem;
  getTime: () => number;
  onSeek: (seconds: number) => void;
  onClose: () => void;
}

/** Ask the AI about the open video (its note) or the whole lesson. */
export function ChatPanel({ lesson, item, getTime, onSeek, onClose }: ChatPanelProps) {
  const { items, settings } = useData();
  const [keySet, setKeySet] = useState<boolean | null>(null);
  const [scope, setScope] = useState<ChatScope>("video");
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

  async function ask(text: string) {
    const requestId = crypto.randomUUID();
    const answerId = crypto.randomUUID();
    const before = history(entries);
    setEntries((list) => [
      ...list,
      { id: crypto.randomUUID(), role: "user", text },
      { id: answerId, role: "assistant", text: "" },
    ]);
    setQuestion("");
    setRunning(true);
    runningId.current = requestId;
    try {
      const time = getTime();
      // The notes as saved, including what was typed a moment ago
      await savesDone(item.id);
      const [model, list] = await Promise.all([chosenModel(), items.listByLesson(lesson.id)]);
      const system = buildSystemPrompt({
        scope,
        lesson,
        items: list,
        currentId: item.id,
        currentTime: time,
      });
      const done = await aiCommands.ask(
        { requestId, model, system, messages: [...before, { role: "user", text }] },
        (event) =>
          updateAnswer(answerId, (e) =>
            event.kind === "text"
              ? { ...e, text: e.text + event.text, note: undefined }
              : { ...e, note: `Gemini is busy, trying again in ${event.afterSecs} s…` },
          ),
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
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const text = question.trim();
    if (text && !running) void ask(text);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends; Shift+Enter makes a new line
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) onSubmit(e);
  }

  return (
    <div className="flex h-full min-h-96 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-1.5">
        <span className="text-sm font-medium">Ask AI</span>
        <div
          role="radiogroup"
          aria-label="What the AI reads"
          className="ml-auto flex rounded-md border p-0.5"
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

      <div className="min-h-0 flex-1 overflow-auto p-3" aria-live="polite">
        {keySet === false ? (
          <p className="text-muted-foreground text-sm">
            To ask questions, add a free Gemini API key in{" "}
            <Link to="/settings" className="text-foreground underline">
              Settings → AI assistant
            </Link>
            .
          </p>
        ) : entries.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Ask about what you&apos;re learning, e.g. “What is this video about?”. The AI reads{" "}
            {scope === "video" ? "this video's note" : "the notes of every video in the lesson"},
            not the video itself.
          </p>
        ) : (
          <ol className="flex flex-col gap-3">
            {entries.map((entry) => (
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
                  entry.text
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
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={onSubmit} className="flex shrink-0 items-end gap-2 border-t p-2">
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
