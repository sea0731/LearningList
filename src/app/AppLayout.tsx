import { useEffect } from "react";
import { Outlet, useNavigate } from "react-router";
import { isSelfTestMode } from "@/lib/selfTest";

/** Frame around every page. */
export function AppLayout() {
  const navigate = useNavigate();

  // Self-test mode (see src/lib/selfTest.ts): go straight to the YouTube test.
  useEffect(() => {
    isSelfTestMode()
      .then((on) => {
        if (on) void navigate("/debug/youtube?auto=1", { replace: true });
      })
      .catch(() => {});
  }, [navigate]);

  return (
    <div className="bg-background text-foreground h-screen overflow-auto">
      <Outlet />
    </div>
  );
}
