import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { routes } from "@/app/routes";
import { DataProvider } from "@/app/DataProvider";
import type { Db } from "@/data/db";
import { createMemoryDb } from "./memoryDb";

/** Renders the whole app at `path` with a fresh in-memory database. */
export function renderApp(path = "/", db: Db = createMemoryDb()) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const result = render(
    <DataProvider db={db}>
      <RouterProvider router={router} />
    </DataProvider>,
  );
  return { ...result, router, db };
}
