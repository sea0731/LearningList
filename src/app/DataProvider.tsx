import { createContext, useContext, useMemo, type ReactNode } from "react";
import { createData, type Data } from "@/data/data";
import type { Db } from "@/data/db";

export type { Data } from "@/data/data";

const DataContext = createContext<Data | null>(null);

/** Gives the pages below it the repositories for `db` (the app's database, or a test one). */
export function DataProvider({ db, children }: { db: Db; children: ReactNode }) {
  const data = useMemo(() => createData(db), [db]);
  return <DataContext.Provider value={data}>{children}</DataContext.Provider>;
}

/** The repositories, inside a `DataProvider`. */
// eslint-disable-next-line react-refresh/only-export-components
export function useData(): Data {
  const data = useContext(DataContext);
  if (!data) throw new Error("useData() needs a <DataProvider> above it");
  return data;
}
