import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  ArrowLeftIcon,
  CheckIcon,
  CircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  MessageSquareIcon,
} from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
import { useData } from "@/app/DataProvider";
import { Button } from "@/components/ui/button";
import type { Lesson } from "@/data/lessons";
import type { LessonItem } from "@/data/lessonItems";
import { onDataChange } from "@/features/mcp/dataChanged";
import { useAsync } from "@/lib/useAsync";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { cn } from "@/lib/utils";
import { youtubeWatchUrl } from "@/lib/youtube/videoId";
import { ChatPanel } from "@/features/chat/ChatPanel";
import type { NoteHandle } from "./NoteEditor";
import { questionBlock } from "./noteQuestions";
import { NotePanel } from "./NotePanel";
import { watchPath } from "./paths";
import { neighbours, parseSplit } from "./split";
import { SplitDivider } from "./SplitDivider";
import { useWatchProgress } from "./useWatchProgress";
import { SHORTCUTS, useWatchShortcuts } from "./useWatchShortcuts";
import { YouTubePlayer } from "./YouTubePlayer";

/** Wide enough for video and note side by side; narrower: video on top, note below. */
const WIDE_QUERY = "(min-width: 900px)";
/** Wide enough for the chat next to the note; narrower: the chat takes the note's place. */
const CHAT_BESIDE_QUERY = "(min-width: 1300px)";

/** The main screen: the video on the left, its note on the right. */
export function WatchPage() {
  const { lessonId = "", itemId = "" } = useParams();
  const { lessons, items, settings } = useData();
  const page = useAsync(async () => {
    const [lesson, list, split] = await Promise.all([
      lessons.get(lessonId),
      items.listByLesson(lessonId),
      settings.get("watchSplit"),
    ]);
    return { lesson, list, split: parseSplit(split) };
  }, [lessons, items, settings, lessonId]);

  useEffect(() => {
    void lessons.markOpened(lessonId).catch(() => {});
  }, [lessons, lessonId]);

  // Changed by an AI client (a video added, marked done): show it
  const reloadPage = page.reload;
  useEffect(
    () => onDataChange((change) => change.lessonId === lessonId && reloadPage()),
    [lessonId, reloadPage],
  );

  if (!page.data) return null;
  const { lesson, list, split } = page.data;
  const item = list.find((i) => i.id === itemId);

  if (!lesson || !item) {
    return (
      <div className="p-6">
        <p>This video isn't in the lesson (any more).</p>
        <Link to={lesson ? `/lessons/${lesson.id}` : "/lessons"} className="underline">
          {lesson ? `Back to ${lesson.title}` : "Back to lessons"}
        </Link>
      </div>
    );
  }

  return <WatchLayout lesson={lesson} list={list} item={item} initialSplit={split} />;
}

function WatchLayout({
  lesson,
  list,
  item,
  initialSplit,
}: {
  lesson: Lesson;
  list: LessonItem[];
  item: LessonItem;
  initialSplit: number;
}) {
  const navigate = useNavigate();
  const { settings, items } = useData();
  const wide = useMediaQuery(WIDE_QUERY);
  const chatBeside = useMediaQuery(CHAT_BESIDE_QUERY) && wide;
  const [chatOpen, setChatOpen] = useState(false);
  // Once opened, the chat stays mounted (hidden when closed), so it keeps its answers
  const [chatUsed, setChatUsed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [split, setSplit] = useState(initialSplit);
  const [dragging, setDragging] = useState(false);
  const playerRef = useRef<YT.Player | null>(null);
  const noteRef = useRef<NoteHandle>(null);
  const addToNote = useCallback((question: string, answer: string) => {
    if (!noteRef.current) return false;
    noteRef.current.addQuestion(questionBlock(question, answer));
    return true;
  }, []);
  const getTime = useCallback(() => playerRef.current?.getCurrentTime?.() ?? 0, []);
  const seek = useCallback((seconds: number) => {
    const player = playerRef.current;
    if (!player) return;
    player.seekTo(seconds, true);
    player.playVideo();
  }, []);
  const { index, previous, next } = neighbours(list, item.id);

  // Done marks changed during this visit (the loaded list doesn't know them)
  const [doneById, setDoneById] = useState<Record<string, boolean>>({});
  const done = doneById[item.id] ?? item.done;
  const setDone = useCallback(
    (id: string, value: boolean) => {
      setDoneById((old) => ({ ...old, [id]: value }));
      items
        .setDone(id, value)
        .catch((e: unknown) => toast.error(`Couldn't save the Done mark: ${String(e)}`));
    },
    [items],
  );
  const markFinished = useCallback((id: string) => setDone(id, true), [setDone]);
  // Marked by an AI client: the mark made here during the visit mustn't hide it
  useEffect(
    () =>
      onDataChange(({ itemId, done }) => {
        if (itemId && done !== undefined) setDoneById((old) => ({ ...old, [itemId]: done }));
      }),
    [],
  );
  const startAt = useWatchProgress(playerRef, item, markFinished);
  const getStart = useCallback(
    (videoId: string) => {
      const video = list.find((i) => i.youtubeVideoId === videoId);
      return video ? startAt(video) : 0;
    },
    [list, startAt],
  );

  function saveSplit(value: number) {
    settings
      .set("watchSplit", String(Math.round(value * 1000) / 1000))
      .catch((e: unknown) => toast.error(`Couldn't save the layout: ${String(e)}`));
  }

  const go = (to: LessonItem) => void navigate(watchPath(lesson.id, to.id));
  useWatchShortcuts(playerRef, {
    next: () => next && go(next),
    previous: () => previous && go(previous),
  });

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b px-4 py-2">
        <Link
          to={`/lessons/${lesson.id}`}
          className="text-muted-foreground hover:text-foreground flex max-w-56 shrink-0 items-center gap-1 text-sm"
        >
          <ArrowLeftIcon className="size-4 shrink-0" />
          <span className="truncate">{lesson.title}</span>
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-center font-medium" title={item.videoTitle}>
          {item.videoTitle}
        </h1>
        <span className="text-muted-foreground shrink-0 text-sm tabular-nums">
          {index + 1} / {list.length}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={!previous}
          title={`Previous video (${SHORTCUTS.previous})`}
          onClick={() => previous && go(previous)}
        >
          <ChevronLeftIcon /> Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!next}
          title={`Next video (${SHORTCUTS.next})`}
          onClick={() => next && go(next)}
        >
          Next <ChevronRightIcon />
        </Button>
        <Button
          variant={done ? "default" : "outline"}
          size="sm"
          title={done ? "Watched. Click to mark it not done." : "Mark this video as watched"}
          onClick={() => setDone(item.id, !done)}
        >
          {done ? (
            <>
              <CheckIcon /> Done
            </>
          ) : (
            <>
              <CircleIcon /> Mark done
            </>
          )}
        </Button>
        <Button
          variant={chatOpen ? "default" : "outline"}
          size="sm"
          aria-pressed={chatOpen}
          onClick={() => {
            setChatUsed(true);
            setChatOpen((open) => !open);
          }}
        >
          <MessageSquareIcon /> Ask AI
        </Button>
      </header>

      {/* Video first in both layouts (left when wide, on top when narrow), so the player isn't
          re-created when the window gets narrower or wider. */}
      <div
        ref={containerRef}
        data-layout={wide ? "wide" : "narrow"}
        className={cn("flex min-h-0 flex-1", wide ? "flex-row" : "flex-col overflow-auto")}
      >
        <section
          aria-label="Video"
          className={cn(
            "flex min-w-0 shrink-0 flex-col",
            wide && "overflow-auto",
            // The iframe would swallow the pointer while the divider is dragged
            dragging && "pointer-events-none select-none",
          )}
          style={wide ? { width: `${split * 100}%` } : undefined}
        >
          <YouTubePlayer
            videoId={item.youtubeVideoId}
            onPlayer={(p) => (playerRef.current = p)}
            getStart={getStart}
            className="aspect-video w-full"
          />
          <div className="flex items-start gap-2 p-3">
            <div className="min-w-0 flex-1">
              <div className="font-medium">{item.videoTitle}</div>
              <div className="text-muted-foreground text-sm">{item.channel}</div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void openUrl(youtubeWatchUrl(item.youtubeVideoId))}
            >
              <ExternalLinkIcon /> YouTube
            </Button>
          </div>
          <p className="text-muted-foreground px-3 pb-3 text-xs" aria-label="Keyboard shortcuts">
            <kbd>{SHORTCUTS.playPause}</kbd> play / pause · <kbd>{SHORTCUTS.next}</kbd> /{" "}
            <kbd>{SHORTCUTS.previous}</kbd> next / previous video · <kbd>Ctrl+Shift+T</kbd> insert
            the time in the note
          </p>
        </section>

        {wide && (
          <div className="flex">
            <SplitDivider
              containerRef={containerRef}
              value={split}
              onChange={setSplit}
              onCommit={saveSplit}
              onDragging={setDragging}
            />
          </div>
        )}

        {/* The editor scrolls by itself */}
        <section
          aria-label="Note"
          className={cn("min-w-0 flex-1", chatOpen && !chatBeside && "hidden")}
        >
          <NotePanel
            key={item.id}
            itemId={item.id}
            getTime={getTime}
            onSeek={seek}
            noteRef={noteRef}
          />
        </section>

        {chatUsed && (
          <section
            aria-label="Chat"
            className={cn(
              "min-w-0",
              chatBeside ? "w-96 shrink-0 border-l" : "flex-1",
              !chatOpen && "hidden",
            )}
          >
            <ChatPanel
              key={item.id}
              lesson={lesson}
              item={item}
              getTime={getTime}
              onSeek={seek}
              onClose={() => setChatOpen(false)}
              onAddToNote={addToNote}
            />
          </section>
        )}
      </div>
    </div>
  );
}
