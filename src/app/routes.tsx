import { Navigate, type RouteObject } from "react-router";
import { AppLayout } from "@/app/AppLayout";
import { YouTubeDebugPage } from "@/features/debug/YouTubeDebugPage";
import { LessonPage } from "@/features/lessons/LessonPage";
import { LessonsPage } from "@/features/lessons/LessonsPage";
import { SettingsPage } from "@/features/settings/SettingsPage";

/** All pages of the app. Shared by the real router and by tests. */
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      { path: "/", element: <Navigate to="/lessons" replace /> },
      { path: "/lessons", element: <LessonsPage /> },
      { path: "/lessons/:lessonId", element: <LessonPage /> },
      { path: "/settings", element: <SettingsPage /> },
      { path: "/debug/youtube", element: <YouTubeDebugPage /> },
      { path: "*", element: <Navigate to="/lessons" replace /> },
    ],
  },
];
