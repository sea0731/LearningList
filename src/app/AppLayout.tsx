import { useEffect } from "react";
import { Outlet, useNavigate } from "react-router";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { useData } from "@/app/DataProvider";
import { autoBackupIfDue } from "@/features/settings/backup";
import { isSelfTestMode } from "@/lib/selfTest";

/** Frame around every page. */
export function AppLayout() {
  const navigate = useNavigate();
  const data = useData();

  // Self-test mode (see src/lib/selfTest.ts): go straight to the YouTube test.
  useEffect(() => {
    isSelfTestMode()
      .then((on) => {
        if (on) void navigate("/debug/youtube?auto=1", { replace: true });
      })
      .catch(() => {});
  }, [navigate]);

  // Once a day, when the app starts
  useEffect(() => {
    autoBackupIfDue(data).catch((e: unknown) =>
      toast.error(`Automatic backup failed: ${String(e)}`),
    );
  }, [data]);

  return (
    <div className="bg-background text-foreground h-screen overflow-auto">
      <Outlet />
      <Toaster richColors position="bottom-right" />
    </div>
  );
}
