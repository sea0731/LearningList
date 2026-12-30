/** Something outside the page changed a lesson (an AI client through the MCP server). */
export interface DataChange {
  lessonId: string;
  itemId?: string;
  /** Set when a video was marked done or not done */
  done?: boolean;
}

const EVENT = "learninglist:data-changed";

/** Tells open pages to show the change. */
export function announceChange(change: DataChange) {
  window.dispatchEvent(new CustomEvent<DataChange>(EVENT, { detail: change }));
}

/** Calls `handler` for each change; returns the function that stops listening. */
export function onDataChange(handler: (change: DataChange) => void): () => void {
  const listener = (e: Event) => handler((e as CustomEvent<DataChange>).detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
