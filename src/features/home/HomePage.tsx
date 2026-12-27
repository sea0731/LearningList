import { useEffect, useState } from "react";
import { Link } from "react-router";
import { getAppInfo, type AppInfo } from "@/lib/appInfo";

/** Placeholder start page until the lessons list exists (Step 6). */
export function HomePage() {
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    getAppInfo()
      .then(setInfo)
      .catch(() => setInfo(null));
  }, []);

  return (
    <main className="bg-background text-foreground flex min-h-screen flex-col items-center justify-center gap-2">
      <h1 className="text-3xl font-semibold">LearningList</h1>
      <p className="text-muted-foreground">Lessons, notes and Claude — coming soon.</p>
      {info && (
        <p className="text-muted-foreground text-sm" data-testid="app-version">
          v{info.version} · Rust backend connected
        </p>
      )}
      <Link to="/debug/youtube" className="text-sm underline">
        YouTube player test
      </Link>
    </main>
  );
}
