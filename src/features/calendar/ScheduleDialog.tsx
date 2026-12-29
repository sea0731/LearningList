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
import type { LessonSchedule } from "@/data/lessonSchedules";
import { localDay } from "@/data/studyLog";
import { useAsync } from "@/lib/useAsync";
import { cn } from "@/lib/utils";
import { shortDate } from "./calendarMath";
import { applySchedule, removeSchedule, spread } from "./schedule";

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface Props {
  open: boolean;
  lessonId: string;
  /** The schedule there is, if any */
  schedule: LessonSchedule | null;
  onClose: () => void;
  /** Plans were made or removed */
  onSaved: () => void;
}

/** Plan a whole lesson: from a day, on some days of the week, some videos a day. */
export function ScheduleDialog({ open, ...props }: Props) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent>{open && <ScheduleForm {...props} />}</DialogContent>
    </Dialog>
  );
}

function ScheduleForm({ lessonId, schedule, onClose, onSaved }: Omit<Props, "open">) {
  const data = useData();
  const today = localDay();
  const { data: videos } = useAsync(
    async () => (await data.items.listByLesson(lessonId)).filter((v) => !v.done),
    [data, lessonId],
  );
  const [startDay, setStartDay] = useState(
    schedule && schedule.startDay > today ? schedule.startDay : today,
  );
  const [weekdays, setWeekdays] = useState<number[]>(schedule?.weekdays ?? [0, 1, 2, 3, 4]);
  const [perDayText, setPerDayText] = useState(String(schedule?.perDay ?? 2));
  const perDay = Math.floor(Number(perDayText));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validDay = /^\d{4}-\d{2}-\d{2}$/.test(startDay);
  const rule = { startDay, weekdays, perDay };
  const days =
    videos && validDay && weekdays.length > 0 && perDay >= 1
      ? spread(
          videos.map((v) => v.id),
          rule,
        )
      : [];
  const title = new Map(videos?.map((v) => [v.id, v.videoTitle]));

  async function run(action: () => Promise<unknown>) {
    setSaving(true);
    try {
      await action();
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (days.length === 0) return;
    void run(() => applySchedule(data, lessonId, rule, today));
  }

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Plan this lesson</DialogTitle>
        <DialogDescription>
          Spreads the videos not done yet over your study days.
          {schedule && " Plans of the old schedule that aren't done are replaced."}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="schedule-start">Start</Label>
          <Input
            id="schedule-start"
            type="date"
            min={today}
            value={startDay}
            onChange={(e) => setStartDay(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="schedule-per-day">Videos per day</Label>
          <Input
            id="schedule-per-day"
            type="number"
            min={1}
            value={perDayText}
            onChange={(e) => setPerDayText(e.target.value)}
          />
        </div>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Study days</legend>
        <div className="flex flex-wrap gap-1">
          {DAY_NAMES.map((name, i) => {
            const on = weekdays.includes(i);
            return (
              <Button
                key={name}
                type="button"
                size="sm"
                variant={on ? "default" : "outline"}
                aria-pressed={on}
                className={cn("w-12")}
                onClick={() =>
                  setWeekdays((old) => (on ? old.filter((d) => d !== i) : [...old, i].sort()))
                }
              >
                {name}
              </Button>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2" aria-label="Preview" role="group">
        {videos?.length === 0 && (
          <p className="text-muted-foreground text-sm">All videos are done: nothing to plan.</p>
        )}
        {weekdays.length === 0 && <p className="text-destructive text-sm">Pick a study day.</p>}
        {days.length > 0 && (
          <>
            <p className="text-sm font-medium">
              {videos!.length} {videos!.length === 1 ? "video" : "videos"} on {days.length} study{" "}
              {days.length === 1 ? "day" : "days"}: {shortDate(days[0].day)} →{" "}
              {shortDate(days[days.length - 1].day)}
            </p>
            <ol className="max-h-48 overflow-y-auto rounded-md border p-2 text-sm">
              {days.map((d) => (
                <li key={d.day} className="flex gap-2 py-0.5">
                  <span className="text-muted-foreground w-24 shrink-0">{shortDate(d.day)}</span>
                  <span className="min-w-0 truncate">
                    {d.itemIds.map((id) => title.get(id)).join(", ")}
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>

      {error && <p className="text-destructive text-sm">{error}</p>}

      <DialogFooter>
        {schedule && (
          <Button
            type="button"
            variant="outline"
            className="sm:mr-auto"
            disabled={saving}
            onClick={() => void run(() => removeSchedule(data, lessonId, today))}
          >
            Stop schedule
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving || days.length === 0}>
          Save plan
        </Button>
      </DialogFooter>
    </form>
  );
}
