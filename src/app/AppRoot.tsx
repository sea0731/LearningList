import { useEffect, useState } from "react";
import { RouterProvider } from "react-router";
import type { Db } from "@/data/db";
import { openTauriDb } from "@/data/tauriDb";
import { DataProvider } from "@/app/DataProvider";
import { router } from "@/app/router";
import { installCloseGuard } from "@/lib/closeGuard";

/** Opens the database, then shows the app. */
export function AppRoot() {
  const [db, setDb] = useState<Db | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    openTauriDb()
      .then(setDb)
      .catch((e: unknown) => setError(String(e)));
    // Unsaved notes are saved before the window closes
    installCloseGuard().catch((e: unknown) => console.error("close guard:", e));
  }, []);

  if (error) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-2 p-8 text-center">
        <h1 className="text-xl font-semibold">The database couldn't be opened</h1>
        <p className="text-muted-foreground max-w-xl text-sm break-all">{error}</p>
      </div>
    );
  }
  if (!db) return null;

  return (
    <DataProvider db={db}>
      <RouterProvider router={router} />
    </DataProvider>
  );
}
