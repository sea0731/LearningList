/** Colors for lessons on the calendar: a dot (`dot`) and a left border (`border`). */
const COLORS = [
  { dot: "bg-sky-500", border: "border-l-sky-500" },
  { dot: "bg-violet-500", border: "border-l-violet-500" },
  { dot: "bg-amber-500", border: "border-l-amber-500" },
  { dot: "bg-rose-500", border: "border-l-rose-500" },
  { dot: "bg-teal-500", border: "border-l-teal-500" },
  { dot: "bg-fuchsia-500", border: "border-l-fuchsia-500" },
  { dot: "bg-lime-500", border: "border-l-lime-500" },
  { dot: "bg-orange-500", border: "border-l-orange-500" },
];

/** A lesson's color: always the same for the same lesson. */
export function lessonColor(lessonId: string): (typeof COLORS)[number] {
  let hash = 0;
  for (const ch of lessonId) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return COLORS[Math.abs(hash) % COLORS.length];
}
