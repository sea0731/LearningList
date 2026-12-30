import { useEffect } from "react";
import { NavLink, Outlet, useMatches, useNavigate } from "react-router";
import { BookOpenIcon, BugIcon, CalendarDaysIcon, SearchIcon, SettingsIcon } from "lucide-react";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { useData } from "@/app/DataProvider";
import type { RouteHandle } from "@/app/routes";
import { ThemeProvider } from "@/app/theme";
import { fillStudyLogFromNotes } from "@/features/calendar/fillStudyLog";
import { useMcpBridge } from "@/features/mcp/useMcpBridge";
import { autoBackupIfDue } from "@/features/settings/backup";
import { isSelfTestMode } from "@/lib/selfTest";
import { cn } from "@/lib/utils";

const navItem = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex items-center gap-2 rounded-md px-3 py-2 text-sm",
    isActive
      ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
      : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60",
  );

/** Frame around every page: side bar on the left, the page on the right. */
export function AppLayout() {
  const navigate = useNavigate();
  const data = useData();
  const fullWidth = useMatches().some((m) => (m.handle as RouteHandle | undefined)?.fullWidth);

  // Self-test mode (see src/lib/selfTest.ts): go straight to the YouTube test.
  useEffect(() => {
    isSelfTestMode()
      .then((on) => {
        if (on) void navigate("/debug/youtube?auto=1", { replace: true });
      })
      .catch(() => {});
  }, [navigate]);

  useMcpBridge(data);

  // Once a day, when the app starts
  useEffect(() => {
    // Once: older notes into the study log (for the calendar)
    fillStudyLogFromNotes(data).catch(() => {});
    autoBackupIfDue(data).catch((e: unknown) =>
      toast.error(`Automatic backup failed: ${String(e)}`),
    );
  }, [data]);

  return (
    <ThemeProvider>
      <div className="bg-background text-foreground flex h-screen">
        {!fullWidth && (
          <nav
            aria-label="Main"
            className="bg-sidebar border-sidebar-border flex w-52 shrink-0 flex-col gap-1 border-r p-3"
          >
            <div className="px-3 pt-1 pb-4 text-lg font-semibold">LearningList</div>
            <NavLink to="/lessons" className={navItem}>
              <BookOpenIcon className="size-4" /> Lessons
            </NavLink>
            <NavLink to="/calendar" className={navItem}>
              <CalendarDaysIcon className="size-4" /> Calendar
            </NavLink>
            <NavLink to="/search" className={navItem}>
              <SearchIcon className="size-4" /> Search
            </NavLink>
            <NavLink to="/settings" className={navItem}>
              <SettingsIcon className="size-4" /> Settings
            </NavLink>
            {import.meta.env.DEV && (
              <NavLink to="/debug/youtube" className={cn(navItem({ isActive: false }), "mt-auto")}>
                <BugIcon className="size-4" /> Player test
              </NavLink>
            )}
          </nav>
        )}
        <main className="min-w-0 flex-1 overflow-auto">
          <Outlet />
        </main>
        <Toaster richColors position="bottom-right" />
      </div>
    </ThemeProvider>
  );
}
