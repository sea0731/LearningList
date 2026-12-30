/**
 * Notes open in an editor right now. Text added by an AI client goes through the editor then,
 * so it shows up and is saved like typing, and the editor's next save can't overwrite it.
 */
const open = new Map<string, (block: string) => void>();

/** Registers the editor of `itemId`; returns the function that unregisters it. */
export function registerOpenNote(itemId: string, append: (block: string) => void): () => void {
  open.set(itemId, append);
  return () => {
    if (open.get(itemId) === append) open.delete(itemId);
  };
}

/** The open editor's way to add text to `itemId`, if the note is open. */
export function openNote(itemId: string): ((block: string) => void) | undefined {
  return open.get(itemId);
}

/** `text` with `block` added at the end, after an empty line. */
export function appendBlock(text: string, block: string): string {
  const before = text.trimEnd();
  return `${before}${before ? "\n\n" : ""}${block.trim()}\n`;
}
