import { Link } from "react-router";
import { CalendarDaysIcon, PlayIcon } from "lucide-react";
import { useData } from "@/app/DataProvider";
import { Button } from "@/components/ui/button";
import { localDay } from "@/data/studyLog";
import { doneInTime } from "@/data/studyPlans";
import { watchPath } from "@/features/watch/paths";
import { useAsync } from "@/lib/useAsync";
import { cn } from "@/lib/utils";
import { lessonColor } from "./lessonColor";

/** Today's planned videos, at the top of the Lessons page; nothing when nothing is planned. */
export function TodayPlans() {
  const { plans } = useData();
  const today = localDay();
  const { data } = useAsync(() => plans.between(today, today), [plans, today]);
  if (!data || data.length === 0) return null;

  return (
    <section aria-label="Today" className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Today</h2>
        <Link
          to="/calendar"
          className="text-muted-foreground flex items-center gap-1 text-sm hover:underline"
        >
          <CalendarDaysIcon className="size-4" /> Calendar
        </Link>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {data.map((plan) => {
          const done = plan.videos.filter((v) => doneInTime(v, plan.day));
          const next = plan.videos.find((v) => !doneInTime(v, plan.day));
          return (
            <li
              key={plan.id}
              aria-label={`Today: ${plan.lessonTitle}`}
              className={cn(
                "bg-card flex flex-col gap-2 rounded-lg border border-l-4 p-3",
                lessonColor(plan.lessonId).border,
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{plan.lessonTitle}</span>
                <span className="text-muted-foreground text-sm">
                  {done.length} / {plan.videos.length} done
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Planned videos done"
                aria-valuemin={0}
                aria-valuemax={plan.videos.length}
                aria-valuenow={done.length}
                className="bg-muted h-1.5 overflow-hidden rounded-full"
              >
                <div
                  className="h-full bg-green-500"
                  style={{
                    width: `${plan.videos.length ? (100 * done.length) / plan.videos.length : 0}%`,
                  }}
                />
              </div>
              {plan.note && <p className="text-muted-foreground text-sm">{plan.note}</p>}
              {next ? (
                <Button asChild size="sm" className="self-start">
                  <Link to={watchPath(plan.lessonId, next.itemId)}>
                    <PlayIcon /> {next.videoTitle}
                  </Link>
                </Button>
              ) : (
                <p className="text-sm text-green-600">✓ All done for today</p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
