import type { RouteObject } from "react-router";
import { HomePage } from "@/features/home/HomePage";

/** All pages of the app. Shared by the real router and by tests. */
export const routes: RouteObject[] = [{ path: "/", element: <HomePage /> }];
