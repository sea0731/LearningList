/**
 * Saves of the same note run one after another, in the order they were asked for, and a note is
 * read only after its saves have finished. So going back to a video right after leaving it shows
 * the text that was just typed.
 */
const pending = new Map<string, Promise<void>>();

/** Runs `write` after the earlier saves of note `id`. */
export function queueSave(id: string, write: () => Promise<void>): Promise<void> {
  const previous = pending.get(id) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(write);
  pending.set(id, next);
  const forget = () => {
    if (pending.get(id) === next) pending.delete(id);
  };
  next.then(forget, forget);
  return next;
}

/** Resolves when all saves of note `id` asked for so far have finished (or failed). */
export async function savesDone(id: string): Promise<void> {
  await pending.get(id)?.catch(() => {});
}
