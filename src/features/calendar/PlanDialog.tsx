import { useState, type FormEvent } from "react";
import { useData } from "@/app/DataProvider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { LessonItem } from "@/data/lessonItems";
import { useAsync } from "@/lib/useAsync";

/** Videos picked at first: the next ones not done yet. */
const FIRST_PICK = 2;

interface Props {
  /** The day to plan, YYYY-MM-DD; null = closed. */
  day: string | null;
  /** Its name, e.g. "Thursday, December 31, 2026" */
  dayName: string;
  onClose: () => void;
  onSaved: () => void;
}

/** Plan a day: a lesson and some of its videos, with an optional note and time goal. */
export function PlanDialog({ day, dayName, onClose, onSaved }: Props) {
  return (
    <Dialog open={day !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {day !== null && (
          <PlanForm day={day} dayName={dayName} onSaved={onSaved} onCancel={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PlanForm({
  day,
  dayName,
  onSaved,
  onCancel,
}: {
  day: string;
  dayName: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { lessons, items, plans } = useData();
  const { data: lessonList } = useAsync(() => lessons.list(), [lessons]);
  const [lessonId, setLessonId] = useState("");
  const [videos, setVideos] = useState<LessonItem[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [count, setCount] = useState(FIRST_PICK);
  const [note, setNote] = useState("");
  const [minutes, setMinutes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nextOnes = (list: LessonItem[], n: number) =>
    new Set(
      list
        .filter((v) => !v.done)
        .slice(0, n)
        .map((v) => v.id),
    );

  async function chooseLesson(id: string) {
    setLessonId(id);
    setVideos(null);
    setPicked(new Set());
    setError(null);
    if (!id) return;
    try {
      const list = await items.listByLesson(id);
      setVideos(list);
      setPicked(nextOnes(list, count));
    } catch (e) {
      setError(`Couldn't load the videos: ${String(e)}`);
    }
  }

  function toggle(id: string) {
    setPicked((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!lessonId || picked.size === 0) {
      setError("Pick a lesson and at least one video");
      return;
    }
    setSaving(true);
    try {
      await plans.create({
        day,
        lessonId,
        // In the lesson's order
        itemIds: (videos ?? []).filter((v) => picked.has(v.id)).map((v) => v.id),
        note,
        minutes: minutes ? Number(minutes) : null,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Plan {dayName}</DialogTitle>
        <DialogDescription>Pick a lesson and the videos to study that day.</DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-2">
        <Label htmlFor="plan-lesson">Lesson</Label>
        <select
          id="plan-lesson"
          className="border-input bg-background h-9 rounded-md border px-2 text-sm"
          value={lessonId}
          onChange={(e) => void chooseLesson(e.target.value)}
        >
          <option value="">Choose a lesson…</option>
          {lessonList?.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </select>
      </div>

      {videos && videos.length === 0 && (
        <p className="text-muted-foreground text-sm">This lesson has no videos yet.</p>
      )}
      {videos && videos.length > 0 && (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Videos</legend>
          <div className="flex items-center gap-2 text-sm">
            <span>The next</span>
            <Input
              type="number"
              min={1}
              max={videos.length}
              aria-label="How many videos"
              className="h-8 w-16"
              value={count}
              onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))}
            />
            <span>not done</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPicked(nextOnes(videos, count))}
            >
              Pick
            </Button>
          </div>
          <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto rounded-md border p-2">
            {videos.map((v, i) => (
              <li key={v.id}>
                <label className="hover:bg-accent flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm">
                  <input type="checkbox" checked={picked.has(v.id)} onChange={() => toggle(v.id)} />
                  <span className="text-muted-foreground w-6 text-right">{i + 1}.</span>
                  <span className="min-w-0 flex-1 truncate">{v.videoTitle}</span>
                  {v.done && <span className="text-xs text-green-600">✓ done</span>}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <div className="flex flex-col gap-2">
          <Label htmlFor="plan-note">Note (optional)</Label>
          <Input id="plan-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="plan-minutes">Minutes (optional)</Label>
          <Input
            id="plan-minutes"
            type="number"
            min={1}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </div>
      </div>

      {error && <p className="text-destructive text-sm">{error}</p>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving || picked.size === 0}>
          Save plan
        </Button>
      </DialogFooter>
    </form>
  );
}
