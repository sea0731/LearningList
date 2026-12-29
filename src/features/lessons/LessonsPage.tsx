import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ListVideoIcon, MoreVerticalIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/app/DataProvider";
import { localDay } from "@/data/studyLog";
import type { StudyPlan } from "@/data/studyPlans";
import { scheduleState } from "@/features/calendar/schedule";
import { ScheduleStatus } from "@/features/calendar/ScheduleStatus";
import { TodayPlans } from "@/features/calendar/TodayPlans";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Lesson } from "@/data/lessons";
import { timeAgo } from "@/lib/timeAgo";
import { useAsync } from "@/lib/useAsync";
import { ImportPlaylistDialog } from "./ImportPlaylistDialog";
import type { ImportResult } from "./importPlaylist";
import { LessonDialog } from "./LessonDialog";
import { LessonProgress } from "./LessonProgress";

/** The lessons list: the app's start page. */
export function LessonsPage() {
  const { lessons, plans } = useData();
  const navigate = useNavigate();
  const { data: list, reload, error } = useAsync(() => lessons.list(), [lessons]);
  const { data: schedulePlans } = useAsync(() => plans.fromSchedules(), [plans]);
  const today = localDay();
  const plansOf = new Map<string, StudyPlan[]>();
  for (const p of schedulePlans ?? [])
    plansOf.set(p.lessonId, [...(plansOf.get(p.lessonId) ?? []), p]);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<Lesson | null>(null);
  const [deleting, setDeleting] = useState<Lesson | null>(null);

  async function remove(lesson: Lesson) {
    try {
      await lessons.remove(lesson.id);
      toast.success(`Deleted “${lesson.title}”`);
    } catch (e) {
      toast.error(`Couldn't delete: ${String(e)}`);
    }
    setDeleting(null);
    reload();
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 p-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Lessons</h1>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setImporting(true)}>
            <ListVideoIcon /> Import playlist
          </Button>
          <Button onClick={() => setCreating(true)}>
            <PlusIcon /> New lesson
          </Button>
        </div>
      </div>

      <TodayPlans />

      {error !== undefined && (
        <p className="text-destructive text-sm">Couldn't load the lessons: {String(error)}</p>
      )}

      {list?.length === 0 && (
        <div className="text-muted-foreground flex flex-col items-center gap-3 rounded-lg border border-dashed p-12 text-center">
          <p className="text-foreground font-medium">No lessons yet</p>
          <p className="text-sm">
            Create a lesson, then add YouTube videos to it. Every video gets its own note. Or import
            a YouTube playlist as a lesson.
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setCreating(true)}>
              <PlusIcon /> Create your first lesson
            </Button>
            <Button variant="outline" onClick={() => setImporting(true)}>
              <ListVideoIcon /> Import a playlist
            </Button>
          </div>
        </div>
      )}

      {list && list.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Lessons">
          {list.map((lesson) => (
            <li
              key={lesson.id}
              className="bg-card hover:border-foreground/20 relative flex flex-col gap-2 rounded-lg border p-4 transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <Link
                  to={`/lessons/${lesson.id}`}
                  className="font-medium break-words after:absolute after:inset-0 hover:underline"
                >
                  {lesson.title}
                </Link>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="relative z-10 -mt-1 -mr-2"
                      aria-label={`Options for ${lesson.title}`}
                    >
                      <MoreVerticalIcon />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setEditing(lesson)}>
                      <PencilIcon /> Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(lesson)}>
                      <Trash2Icon /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {lesson.description && (
                <p className="text-muted-foreground line-clamp-2 text-sm">{lesson.description}</p>
              )}
              <LessonProgress
                className="mt-auto pt-1"
                done={lesson.doneCount}
                total={lesson.videoCount}
              />
              {(() => {
                const state = scheduleState(plansOf.get(lesson.id) ?? [], today);
                return state && <ScheduleStatus state={state} className="text-xs" />;
              })()}
              <p className="text-muted-foreground text-xs">
                {lesson.videoCount} {lesson.videoCount === 1 ? "video" : "videos"} ·{" "}
                {lesson.lastOpenedAt
                  ? `opened ${timeAgo(lesson.lastOpenedAt)}`
                  : `created ${timeAgo(lesson.createdAt)}`}
              </p>
            </li>
          ))}
        </ul>
      )}

      <LessonDialog
        open={creating}
        onOpenChange={setCreating}
        onSave={async (fields) => {
          const lesson = await lessons.create(fields);
          setCreating(false);
          void navigate(`/lessons/${lesson.id}`);
        }}
      />

      <ImportPlaylistDialog
        open={importing}
        onOpenChange={setImporting}
        onImported={(result) => {
          setImporting(false);
          toast.success(importMessage(result));
          void navigate(`/lessons/${result.lesson.id}`);
        }}
      />

      <LessonDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        initial={editing ?? undefined}
        onSave={async (fields) => {
          await lessons.update(editing!.id, fields);
          setEditing(null);
          reload();
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this lesson?"
        confirmLabel="Delete lesson"
        destructive
        onConfirm={() => deleting && void remove(deleting)}
      >
        “{deleting?.title}” and its {deleting?.videoCount ?? 0} videos, notes and chats will be
        deleted. A backup from before can bring it back (Settings → Backup).
      </ConfirmDialog>
    </div>
  );
}

function importMessage({ lesson, created, added, skipped }: ImportResult): string {
  const videos = (n: number) => `${n} ${n === 1 ? "video" : "videos"}`;
  const left = skipped > 0 ? ` (${videos(skipped)} left out: deleted or private)` : "";
  if (created) return `Imported “${lesson.title}” with ${videos(added)}${left}`;
  if (added === 0) return `“${lesson.title}” is up to date: no new videos`;
  return `Added ${videos(added)} to “${lesson.title}”${left}`;
}
