import { useEffect } from "react";
import { toast } from "sonner";
import type { Data } from "@/app/DataProvider";
import { mcpCommands } from "@/lib/mcpCommands";
import { handleMcpRequest } from "./handleMcpRequest";

/** While the app runs: makes the changes AI clients ask for, and answers them. */
export function useMcpBridge(data: Data) {
  useEffect(() => {
    let stop: (() => void) | null = null;
    let gone = false;
    mcpCommands
      .onRequest((request) => {
        handleMcpRequest(data, request)
          .catch((e: unknown) => ({
            ok: false,
            message: `LearningList failed: ${String(e)}`,
            notice: undefined,
          }))
          .then(async (answer) => {
            if (answer.notice) toast.info(answer.notice);
            await mcpCommands.reply(request.id, answer.ok, answer.message);
          })
          .catch(() => {});
      })
      .then((unlisten) => {
        if (gone) unlisten();
        else stop = unlisten;
      })
      .catch(() => {});
    return () => {
      gone = true;
      stop?.();
    };
  }, [data]);
}
