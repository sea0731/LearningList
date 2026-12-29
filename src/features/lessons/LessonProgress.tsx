import { CircleCheckIcon, CircleDashedIcon, CircleDotIcon, CircleIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { percentDone, progressStatus, type ProgressStatus } from "./progressStatus";

const STYLES: Record<
  ProgressStatus,
  { label: string; badge: string; bar: string; icon: typeof CircleIcon }
> = {
  empty: {
    label: "No videos",
    badge: "bg-muted text-muted-foreground",
    bar: "bg-muted-foreground/40",
    icon: CircleDashedIcon,
  },
  notStarted: {
    label: "Not started",
    badge: "bg-muted text-muted-foreground",
    bar: "bg-muted-foreground/40",
    icon: CircleIcon,
  },
  inProgress: {
    label: "In progress",
    badge: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
    bar: "bg-blue-500",
    icon: CircleDotIcon,
  },
  done: {
    label: "Done",
    badge: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
    bar: "bg-green-600 dark:bg-green-500",
    icon: CircleCheckIcon,
  },
};

/** A lesson's progress: a colored status, a bar and "3 / 10 done · 30%". */
export function LessonProgress({
  done,
  total,
  className,
}: {
  done: number;
  total: number;
  className?: string;
}) {
  const status = progressStatus(done, total);
  const percent = percentDone(done, total);
  const style = STYLES[status];
  const Icon = style.icon;
  return (
    <div className={cn("flex flex-col gap-1.5", className)} data-status={status}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
            style.badge,
          )}
        >
          <Icon className="size-3" /> {style.label}
        </span>
        {total > 0 && (
          <span className="text-muted-foreground tabular-nums">
            {done} / {total} done · {percent}%
          </span>
        )}
      </div>
      <div
        role="progressbar"
        aria-label="Videos done"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={Math.min(done, total)}
        aria-valuetext={`${done} of ${total} videos done`}
        className="bg-muted h-1.5 overflow-hidden rounded-full"
      >
        <div
          className={cn("h-full rounded-full transition-[width]", style.bar)}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
