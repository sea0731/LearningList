import { afterEach, describe, expect, it, vi } from "vitest";
import { onBeforeClose, runBeforeClose } from "./beforeClose";

afterEach(() => vi.useRealTimers());

describe("beforeClose", () => {
  it("runs the registered tasks until they are removed", async () => {
    const task = vi.fn().mockResolvedValue(undefined);
    const remove = onBeforeClose(task);
    await runBeforeClose();
    expect(task).toHaveBeenCalledTimes(1);

    remove();
    await runBeforeClose();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("waits for the tasks and ignores their errors", async () => {
    let done = false;
    const removeA = onBeforeClose(async () => {
      await new Promise((r) => setTimeout(r, 10));
      done = true;
    });
    const removeB = onBeforeClose(() => Promise.reject(new Error("offline")));
    await runBeforeClose();
    expect(done).toBe(true);
    removeA();
    removeB();
  });

  it("doesn't wait longer than the timeout", async () => {
    vi.useFakeTimers();
    const remove = onBeforeClose(() => new Promise(() => {}));
    const closing = runBeforeClose(3000);
    await vi.advanceTimersByTimeAsync(3000);
    await expect(closing).resolves.toBeUndefined();
    remove();
  });
});
