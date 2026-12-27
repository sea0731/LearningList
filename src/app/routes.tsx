import type { RouteObject } from "react-router";
import { AppLayout } from "@/app/AppLayout";
import { HomePage } from "@/features/home/HomePage";
import { YouTubeDebugPage } from "@/features/debug/YouTubeDebugPage";

/** All pages of the app. Shared by the real router and by tests. */
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/debug/youtube", element: <YouTubeDebugPage /> },
    ],
  },
];
