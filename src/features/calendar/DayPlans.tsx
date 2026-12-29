import { Link } from "react-router";
import { CalendarPlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/app/DataProvider";
import { Button } from "@/components/ui/button";
import { doneInTime, planStatus, type PlanStatus, type StudyPlan } from "@/data/studyPlans";
import { watchPath } from "@/features/watch/paths";
import { cn } from "@/lib/utils";
import { lessonColor } from "./lessonColor";

const STATUS: Record<PlanStatus, { label: string; className: string }> = {
  done: {
    label: "Done",
    className: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  },
  missed: {
    label: "Missed",
    className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  },
  planned: {
    label: "Planned",
    className: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  },
};

interface Props {
  day: string;
  today: string;
  plans: StudyPlan[];
  /** Opens the dialog to plan this day. */
  onPlan: () => void;
  /** A plan was moved or deleted. */
  onChanged: () => void;
}

/** The plans of a day, with Plan (today and later), Move to today (missed) and Delete. */
export function DayPlans({ day, today, plans, onPlan, onChanged }: Props) {
  const { plans: repo } = useData();

  async function run(action: () => Promise<void>, done: string) {
    try {
      await action();
      toast.success(done);
    } catch (e) {
      toast.error(`Couldn't change the plan: ${String(e)}`);
    }
    onChanged();
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Plans</h3>
        {day >= today && (
          <Button variant="outline" size="sm" onClick={onPlan}>
            <CalendarPlusIcon /> Plan
          </Button>
        )}
      </div>
      {plans.length === 0 && (
        <p className="text-muted-foreground text-sm">
          {day >= today ? "Nothing planned yet." : "Nothing was planned."}
        </p>
      )}
      {plans.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Plans">
          {plans.map((plan) => {
            const status = planStatus(plan, today);
            const doneCount = plan.videos.filter((v) => doneInTime(v, plan.day)).length;
            return (
              <li
                key={plan.id}
                aria-label={`Plan: ${plan.lessonTitle}`}
                className={cn(
                  "rounded-md border border-l-4 p-3",
                  lessonColor(plan.lessonId).border,
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{plan.lessonTitle}</span>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-xs font-medium",
                      STATUS[status].className,
                    )}
                  >
                    {STATUS[status].label}
                  </span>
                  <span className="text-muted-foreground text-sm">
                    {doneCount} / {plan.videos.length} done
                    {plan.minutes ? ` · goal ${plan.minutes} min` : ""}
                  </span>
                  <span className="ml-auto flex gap-1">
                    {status === "missed" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void run(() => repo.moveTo(plan.id, today), "Moved to today")
                        }
                      >
                        Move to today
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Delete plan"
                      onClick={() => void run(() => repo.remove(plan.id), "Plan deleted")}
                    >
                      <Trash2Icon />
                    </Button>
                  </span>
                </div>
                {plan.note && <p className="text-muted-foreground mt-1 text-sm">{plan.note}</p>}
                <ul className="mt-2 flex flex-col gap-0.5 text-sm">
                  {plan.videos.map((v) => (
                    <li key={v.itemId}>
                      <Link to={watchPath(plan.lessonId, v.itemId)} className="hover:underline">
                        <span
                          className={cn(
                            "inline-block w-5",
                            doneInTime(v, plan.day) && "text-green-600",
                          )}
                        >
                          {doneInTime(v, plan.day) ? "✓" : "○"}
                        </span>
                        {v.videoTitle}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
