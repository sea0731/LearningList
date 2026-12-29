import { cn } from "@/lib/utils";
import { shortDate } from "./calendarMath";
import type { ScheduleState } from "./schedule";

/** "Finish Fri, Jan 8 · on track", "… · 2 days behind" or "✓ Schedule done". */
export function ScheduleStatus({ state, className }: { state: ScheduleState; className?: string }) {
  if (state.done) return <p className={cn("text-sm text-green-600", className)}>✓ Schedule done</p>;
  return (
    <p className={cn("text-sm", className)} aria-label="Schedule">
      <span className="text-muted-foreground">Finish {shortDate(state.finishDay)} · </span>
      {state.behind === 0 ? (
        <span className="text-green-600">on track</span>
      ) : (
        <span className="font-medium text-amber-600">
          {state.behind} {state.behind === 1 ? "day" : "days"} behind
        </span>
      )}
    </p>
  );
}
