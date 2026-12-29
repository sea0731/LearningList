import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { ChevronLeftIcon, ChevronRightIcon, FlameIcon } from "lucide-react";
import { useData } from "@/app/DataProvider";
import { Button } from "@/components/ui/button";
import type { DayActivity } from "@/data/studyLog";
import { planStatus, type StudyPlan } from "@/data/studyPlans";
import { localDay } from "@/data/studyLog";
import { watchPath } from "@/features/watch/paths";
import { useAsync } from "@/lib/useAsync";
import { cn } from "@/lib/utils";
import {
  addDays,
  addMonths,
  formatStudyTime,
  monthGrid,
  monthOf,
  monthRange,
  parseDay,
  streak,
  studyLevel,
  sumTotals,
  weekStart,
  type Month,
} from "./calendarMath";
import { DayPlans } from "./DayPlans";
import { lessonColor } from "./lessonColor";
import { PlanDialog } from "./PlanDialog";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Background of a day by how much was studied (none, a little, more, a lot). */
const LEVEL_COLORS = [
  "",
  "bg-emerald-100 dark:bg-emerald-950",
  "bg-emerald-300 dark:bg-emerald-800",
  "bg-emerald-500 text-white dark:bg-emerald-600",
];

const longDate = (day: string) =>
  parseDay(day).toLocaleDateString("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

const monthName = ({ year, month }: Month) =>
  new Date(year, month, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });

/** Calendar of what was studied: a month of colored days, and what was done on the picked day. */
export function CalendarPage() {
  const { studyLog, plans } = useData();
  const [params, setParams] = useSearchParams();
  const today = localDay();
  const picked = /^\d{4}-\d{2}-\d{2}$/.test(params.get("day") ?? "") ? params.get("day")! : today;
  const [shown, setShown] = useState<Month>(() => monthOf(picked));
  const [planning, setPlanning] = useState(false);

  const weeks = monthGrid(shown);
  const gridFrom = weeks[0][0].day;
  const gridTo = weeks[weeks.length - 1][6].day;
  const thisWeek = weekStart(today);

  const { data: dayTotals, error } = useAsync(
    () => studyLog.totals(gridFrom, gridTo),
    [studyLog, gridFrom, gridTo],
  );
  const { data: weekTotals } = useAsync(
    () => studyLog.totals(thisWeek, addDays(thisWeek, 6)),
    [studyLog, thisWeek],
  );
  const { data: studyDays } = useAsync(() => studyLog.studyDays(today), [studyLog, today]);
  const { data: activity } = useAsync(() => studyLog.onDay(picked), [studyLog, picked]);
  const { data: gridPlans, reload: reloadPlans } = useAsync(
    () => plans.between(gridFrom, gridTo),
    [plans, gridFrom, gridTo],
  );
  // The picked day can be outside the grid (another month is shown)
  const { data: pickedPlans, reload: reloadPicked } = useAsync(
    () => plans.between(picked, picked),
    [plans, picked],
  );
  const plansChanged = () => {
    reloadPlans();
    reloadPicked();
  };

  const byDay = new Map((dayTotals ?? []).map((t) => [t.day, t]));
  const plansByDay = new Map<string, StudyPlan[]>();
  for (const p of gridPlans ?? []) plansByDay.set(p.day, [...(plansByDay.get(p.day) ?? []), p]);
  const { from, to } = monthRange(shown);
  const month = sumTotals((dayTotals ?? []).filter((t) => t.day >= from && t.day <= to));
  const week = sumTotals(weekTotals ?? []);
  const days = streak(studyDays ?? [], today);

  function pick(day: string) {
    setParams(day === today ? {} : { day }, { replace: true });
    setShown(monthOf(day));
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Calendar</h1>
        <p className="flex items-center gap-1 text-sm font-medium" aria-label="Streak">
          <FlameIcon
            className={cn("size-4", days > 0 ? "text-orange-500" : "text-muted-foreground")}
          />
          {days > 0 ? `${days} ${days === 1 ? "day" : "days"} in a row` : "No streak yet"}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Summary label="This week" {...week} />
        <Summary label={monthName(shown)} {...month} />
      </div>

      {error !== undefined && (
        <p className="text-destructive text-sm">Couldn't load the study log: {String(error)}</p>
      )}

      <section aria-label="Month" className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous month"
            onClick={() => setShown((m) => addMonths(m, -1))}
          >
            <ChevronLeftIcon />
          </Button>
          <h2 className="min-w-40 text-center text-lg font-semibold">{monthName(shown)}</h2>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next month"
            onClick={() => setShown((m) => addMonths(m, 1))}
          >
            <ChevronRightIcon />
          </Button>
          <Button variant="outline" className="ml-auto" onClick={() => pick(today)}>
            Today
          </Button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((w) => (
            <div key={w} className="text-muted-foreground pb-1 text-xs font-medium">
              {w}
            </div>
          ))}
          {weeks.flat().map(({ day, inMonth }) => {
            const total = byDay.get(day);
            const level = studyLevel(total);
            const time = total ? formatStudyTime(total.watchedSeconds) : "";
            const dayPlans = plansByDay.get(day) ?? [];
            const summary = [
              time || (level > 0 ? "studied" : ""),
              dayPlans.length > 0 &&
                `${dayPlans.length} ${dayPlans.length === 1 ? "plan" : "plans"}`,
            ]
              .filter(Boolean)
              .join(", ");
            return (
              <button
                key={day}
                type="button"
                onClick={() => pick(day)}
                aria-label={summary ? `${longDate(day)}: ${summary}` : longDate(day)}
                aria-pressed={day === picked}
                aria-current={day === today ? "date" : undefined}
                className={cn(
                  "flex aspect-square flex-col items-center justify-center rounded-md border text-sm transition-colors",
                  LEVEL_COLORS[level],
                  level === 0 && "hover:bg-accent",
                  !inMonth && "opacity-40",
                  day === today && "font-bold underline underline-offset-4",
                  day === picked ? "ring-ring ring-2 ring-offset-1" : "border-transparent",
                )}
              >
                {parseDay(day).getDate()}
                {dayPlans.length > 0 && (
                  <span className="flex gap-0.5" aria-hidden>
                    {dayPlans.slice(0, 4).map((p) => (
                      <span
                        key={p.id}
                        className={cn(
                          "size-1.5 rounded-full",
                          lessonColor(p.lessonId).dot,
                          planStatus(p, today) === "missed" && "ring-1 ring-red-500",
                        )}
                      />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <Legend />
      </section>

      <DayDetails day={picked} isToday={picked === today} activity={activity}>
        <DayPlans
          day={picked}
          today={today}
          plans={pickedPlans ?? []}
          onPlan={() => setPlanning(true)}
          onChanged={plansChanged}
        />
      </DayDetails>
      <PlanDialog
        day={planning ? picked : null}
        dayName={longDate(picked)}
        onClose={() => setPlanning(false)}
        onSaved={() => {
          setPlanning(false);
          plansChanged();
        }}
      />
    </div>
  );
}

function Summary({
  label,
  watchedSeconds,
  videosFinished,
}: {
  label: string;
  watchedSeconds: number;
  videosFinished: number;
}) {
  return (
    <div className="bg-card rounded-lg border p-3" role="group" aria-label={label}>
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className="text-lg font-semibold">{formatStudyTime(watchedSeconds) || "0 min"}</div>
      <div className="text-muted-foreground text-sm">
        {videosFinished} {videosFinished === 1 ? "video" : "videos"} finished
      </div>
    </div>
  );
}

function Legend() {
  const items = ["None", "A little", "15+ min", "45+ min"];
  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-3 text-xs">
      {items.map((label, level) => (
        <span key={label} className="flex items-center gap-1">
          <span className={cn("size-3 rounded-sm border", LEVEL_COLORS[level])} />
          {label}
        </span>
      ))}
    </div>
  );
}

/** What was done on the picked day, grouped by lesson. */
function DayDetails({
  day,
  isToday,
  activity,
  children,
}: {
  day: string;
  isToday: boolean;
  activity: DayActivity[] | undefined;
  children: ReactNode;
}) {
  const lessons: { lessonId: string; title: string; videos: DayActivity[] }[] = [];
  for (const a of activity ?? []) {
    const last = lessons[lessons.length - 1];
    if (last?.lessonId === a.lessonId) last.videos.push(a);
    else lessons.push({ lessonId: a.lessonId, title: a.lessonTitle, videos: [a] });
  }

  return (
    <section aria-label="Day" className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">
        {isToday ? "Today" : longDate(day)}
        {isToday && (
          <span className="text-muted-foreground ml-2 text-sm font-normal">{longDate(day)}</span>
        )}
      </h2>
      {children}
      <h3 className="text-sm font-medium">Studied</h3>
      {activity && lessons.length === 0 && (
        <p className="text-muted-foreground text-sm">
          {isToday ? "Nothing studied yet today." : "Nothing studied on this day."}
        </p>
      )}
      {lessons.map((lesson) => (
        <div key={lesson.lessonId} className="flex flex-col gap-1">
          <h4 className="text-muted-foreground text-sm">{lesson.title}</h4>
          <ul className="flex flex-col gap-1" aria-label={lesson.title}>
            {lesson.videos.map((v) => (
              <li key={v.itemId}>
                <Link
                  to={watchPath(v.lessonId, v.itemId)}
                  className="hover:bg-accent flex flex-wrap items-baseline justify-between gap-x-3 rounded-md border px-3 py-2"
                >
                  <span className="font-medium">{v.videoTitle}</span>
                  <span className="text-muted-foreground text-sm">{describe(v)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** "25 min watched · finished · 2 note edits · 1 question" */
function describe(a: DayActivity): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return [
    a.watchedSeconds > 0 && `${formatStudyTime(a.watchedSeconds)} watched`,
    a.finished && "✓ finished",
    a.noteEdits > 0 && plural(a.noteEdits, "note edit"),
    a.questions > 0 && plural(a.questions, "question"),
  ]
    .filter(Boolean)
    .join(" · ");
}
