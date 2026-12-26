import { useEffect } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeftIcon } from "lucide-react";
import { useData } from "@/app/DataProvider";
import { useAsync } from "@/lib/useAsync";

/** One lesson: its videos (Step 7). */
export function LessonPage() {
  const { lessonId = "" } = useParams();
  const { lessons } = useData();
  const { data: lesson, loading } = useAsync(() => lessons.get(lessonId), [lessons, lessonId]);

  useEffect(() => {
    void lessons.markOpened(lessonId).catch(() => {});
  }, [lessons, lessonId]);

  if (loading && !lesson) return null;
  if (!lesson) {
    return (
      <div className="p-6">
        <p>This lesson doesn't exist (any more).</p>
        <Link to="/lessons" className="underline">
          Back to lessons
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 p-6">
      <Link
        to="/lessons"
        className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-sm"
      >
        <ArrowLeftIcon className="size-4" /> Lessons
      </Link>
      <h1 className="text-2xl font-semibold">{lesson.title}</h1>
      {lesson.description && <p className="text-muted-foreground">{lesson.description}</p>}
    </div>
  );
}
