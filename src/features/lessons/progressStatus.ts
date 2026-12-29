export type ProgressStatus = "empty" | "notStarted" | "inProgress" | "done";

/** Where a lesson stands, from how many of its videos are done. */
export function progressStatus(done: number, total: number): ProgressStatus {
  if (total === 0) return "empty";
  if (done >= total) return "done";
  return done > 0 ? "inProgress" : "notStarted";
}

/** Whole percent done (0 for a lesson without videos). */
export function percentDone(done: number, total: number): number {
  return total > 0 ? Math.round((Math.min(done, total) / total) * 100) : 0;
}
