import { useEffect, useState } from "react";
import { Link } from "react-router";
import { getAppInfo, type AppInfo } from "@/lib/appInfo";
import { useData } from "@/app/DataProvider";

/** Placeholder start page until the lessons list exists (Step 6). */
export function HomePage() {
  const { lessons } = useData();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [lessonCount, setLessonCount] = useState<number | null>(null);

  useEffect(() => {
    getAppInfo()
      .then(setInfo)
      .catch(() => setInfo(null));
  }, []);

  useEffect(() => {
    lessons
      .list()
      .then((list) => setLessonCount(list.length))
      .catch(() => setLessonCount(null));
  }, [lessons]);

  return (
    <main className="bg-background text-foreground flex min-h-screen flex-col items-center justify-center gap-2">
      <h1 className="text-3xl font-semibold">LearningList</h1>
      <p className="text-muted-foreground">Lessons, notes and Claude — coming soon.</p>
      {info && (
        <p className="text-muted-foreground text-sm" data-testid="app-version">
          v{info.version} · Rust backend connected
        </p>
      )}
      {lessonCount !== null && (
        <p className="text-muted-foreground text-sm" data-testid="db-status">
          Database ready · {lessonCount} lessons
        </p>
      )}
      <Link to="/debug/youtube" className="text-sm underline">
        YouTube player test
      </Link>
    </main>
  );
}
