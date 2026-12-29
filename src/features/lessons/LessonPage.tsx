import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeftIcon, FileDownIcon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/app/DataProvider";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import type { LessonItem } from "@/data/lessonItems";
import { dialogs } from "@/lib/dialogs";
import { exportFile } from "@/lib/exportFile";
import { useAsync } from "@/lib/useAsync";
import { AddVideoDialog } from "./AddVideoDialog";
import { exportFileName, lessonMarkdown } from "./exportMarkdown";
import { LessonProgress } from "./LessonProgress";
import { VideoList } from "./VideoList";
import { addVideo, moveId, refreshMissingTitles } from "./videos";

/** One lesson: its videos in order. */
export function LessonPage() {
  const { lessonId = "" } = useParams();
  const data = useData();
  const { lessons, items } = data;
  const { data: lesson, loading } = useAsync(() => lessons.get(lessonId), [lessons, lessonId]);
  const videos = useAsync(() => items.listByLesson(lessonId), [items, lessonId]);
  // Shown right away while a reorder is being saved
  const [order, setOrder] = useState<LessonItem[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<LessonItem | null>(null);

  const list = order ?? videos.data ?? [];

  useEffect(() => {
    void lessons.markOpened(lessonId).catch(() => {});
  }, [lessons, lessonId]);

  // Titles that couldn't be fetched when the video was added (offline): try again
  const loaded = videos.data;
  const reloadVideos = videos.reload;
  useEffect(() => {
    if (!loaded?.some((i) => !i.metaFetched)) return;
    refreshMissingTitles(data, loaded)
      .then((n) => n > 0 && reloadVideos())
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the list was loaded
  }, [loaded]);

  async function onAdd(link: string): Promise<string | null> {
    const result = await addVideo(data, lessonId, link);
    if (!result.ok) return result.error;
    setAdding(false);
    if (result.titleMissing) {
      toast.warning("Added. The title couldn't be fetched (offline?); it will be fetched later.");
    } else {
      toast.success(`Added “${result.item.videoTitle}”`);
    }
    videos.reload();
    return null;
  }

  async function onMove(from: number, to: number) {
    if (to < 0 || to >= list.length) return;
    const ids = moveId(
      list.map((i) => i.id),
      from,
      to,
    );
    setOrder(ids.map((id) => list.find((i) => i.id === id)!));
    try {
      await items.reorder(lessonId, ids);
    } catch (e) {
      toast.error(`Couldn't save the order: ${String(e)}`);
    }
    videos.reload();
    setOrder(null);
  }

  async function onToggleDone(item: LessonItem) {
    const done = !item.done;
    setOrder((old) => old?.map((i) => (i.id === item.id ? { ...i, done } : i)) ?? null);
    try {
      await items.setDone(item.id, done);
    } catch (e) {
      toast.error(`Couldn't save the Done mark: ${String(e)}`);
    }
    videos.reload();
  }

  async function onExport() {
    if (!lesson) return;
    try {
      const path = await dialogs.saveMarkdown(exportFileName(lesson.title));
      if (!path) return;
      // Fresh from the database: notes may have changed since the list was loaded
      const text = lessonMarkdown(lesson, await items.listByLesson(lessonId));
      await exportFile.saveMarkdown(path, text);
      toast.success(`Exported to ${path}`);
    } catch (e) {
      toast.error(`Couldn't export: ${String(e)}`);
    }
  }

  async function onConfirmRemove(item: LessonItem) {
    setRemoving(null);
    try {
      await items.remove(item.id);
      toast.success(`Removed “${item.videoTitle}”`);
    } catch (e) {
      toast.error(`Couldn't remove: ${String(e)}`);
    }
    videos.reload();
  }

  if (loading && !lesson) return null;
  if (!lesson) {
    return (
      <div className="p-6">
        <p>This lesson doesn't exist (any more).</p>
        <Link to="/lessons" className="underline">
          Back to lessons
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4 p-6">
      <Link
        to="/lessons"
        className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1 text-sm"
      >
        <ArrowLeftIcon className="size-4" /> Lessons
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{lesson.title}</h1>
          {lesson.description && <p className="text-muted-foreground mt-1">{lesson.description}</p>}
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            variant="outline"
            disabled={list.length === 0}
            title="All videos and notes of this lesson in one Markdown file"
            onClick={() => void onExport()}
          >
            <FileDownIcon /> Export
          </Button>
          <Button onClick={() => setAdding(true)}>
            <PlusIcon /> Add video
          </Button>
        </div>
      </div>

      {list.length > 0 && (
        <LessonProgress done={list.filter((i) => i.done).length} total={list.length} />
      )}

      {videos.data?.length === 0 && (
        <div className="text-muted-foreground flex flex-col items-center gap-3 rounded-lg border border-dashed p-12 text-center">
          <p className="text-foreground font-medium">No videos yet</p>
          <p className="text-sm">Paste a YouTube link to add the first video of this lesson.</p>
          <Button variant="outline" onClick={() => setAdding(true)}>
            <PlusIcon /> Add a video
          </Button>
        </div>
      )}

      {list.length > 0 && (
        <VideoList
          items={list}
          onMove={onMove}
          onToggleDone={(item) => void onToggleDone(item)}
          onRemove={setRemoving}
        />
      )}

      <AddVideoDialog open={adding} onOpenChange={setAdding} onAdd={onAdd} />

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Remove this video?"
        confirmLabel="Remove video"
        destructive
        onConfirm={() => removing && void onConfirmRemove(removing)}
      >
        “{removing?.videoTitle}” is removed from the lesson, together with its note and chats.
      </ConfirmDialog>
    </div>
  );
}
