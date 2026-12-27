/**
 * Work that must finish before the window closes (e.g. saving a note that is being typed).
 * `installCloseGuard` (in `closeGuard.ts`) runs it when the user closes the window.
 */
type Task = () => Promise<unknown>;

const tasks = new Set<Task>();

/** Runs `task` before the window closes, until the returned function is called. */
export function onBeforeClose(task: Task): () => void {
  tasks.add(task);
  return () => {
    tasks.delete(task);
  };
}

/**
 * Runs every task and waits for them, but not longer than `timeoutMs`, so a hanging save can't
 * keep the window open. Errors are ignored: the window closes anyway.
 */
export async function runBeforeClose(timeoutMs = 3000): Promise<void> {
  const all = Promise.allSettled([...tasks].map((task) => task()));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });
  await Promise.race([all, timeout]);
  clearTimeout(timer);
}
