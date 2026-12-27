import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Db } from "@/data/db";
import { lessonsRepo } from "@/data/lessons";
import { lessonItemsRepo } from "@/data/lessonItems";
import { settingsRepo } from "@/data/settings";

/** Everything pages need to read and write data. */
export interface Data {
  db: Db;
  lessons: ReturnType<typeof lessonsRepo>;
  items: ReturnType<typeof lessonItemsRepo>;
  settings: ReturnType<typeof settingsRepo>;
}

const DataContext = createContext<Data | null>(null);

/** Gives the pages below it the repositories for `db` (the app's database, or a test one). */
export function DataProvider({ db, children }: { db: Db; children: ReactNode }) {
  const data = useMemo<Data>(
    () => ({
      db,
      lessons: lessonsRepo(db),
      items: lessonItemsRepo(db),
      settings: settingsRepo(db),
    }),
    [db],
  );
  return <DataContext.Provider value={data}>{children}</DataContext.Provider>;
}

/** The repositories, inside a `DataProvider`. */
// eslint-disable-next-line react-refresh/only-export-components
export function useData(): Data {
  const data = useContext(DataContext);
  if (!data) throw new Error("useData() needs a <DataProvider> above it");
  return data;
}
