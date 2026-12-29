import { Navigate, type RouteObject } from "react-router";
import { AppLayout } from "@/app/AppLayout";
import { CalendarPage } from "@/features/calendar/CalendarPage";
import { YouTubeDebugPage } from "@/features/debug/YouTubeDebugPage";
import { LessonPage } from "@/features/lessons/LessonPage";
import { LessonsPage } from "@/features/lessons/LessonsPage";
import { SearchPage } from "@/features/search/SearchPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { WatchPage } from "@/features/watch/WatchPage";

/** Extra information a route gives the layout. */
export interface RouteHandle {
  /** Hide the side bar so the page gets the whole window. */
  fullWidth?: boolean;
}

/** All pages of the app. Shared by the real router and by tests. */
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      { path: "/", element: <Navigate to="/lessons" replace /> },
      { path: "/lessons", element: <LessonsPage /> },
      { path: "/lessons/:lessonId", element: <LessonPage /> },
      {
        path: "/lessons/:lessonId/watch/:itemId",
        element: <WatchPage />,
        handle: { fullWidth: true } satisfies RouteHandle,
      },
      { path: "/calendar", element: <CalendarPage /> },
      { path: "/search", element: <SearchPage /> },
      { path: "/settings", element: <SettingsPage /> },
      { path: "/debug/youtube", element: <YouTubeDebugPage /> },
      { path: "*", element: <Navigate to="/lessons" replace /> },
    ],
  },
];
