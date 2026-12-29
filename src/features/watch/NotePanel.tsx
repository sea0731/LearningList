import type { LessonItem } from "@/data/lessonItems";

/** The video's note. (Read-only for now; the editor comes in Step 9.) */
export function NotePanel({ item }: { item: LessonItem }) {
  return (
    <div className="p-4">
      <pre className="font-sans text-sm whitespace-pre-wrap" data-testid="note-text">
        {item.noteMarkdown}
      </pre>
    </div>
  );
}
