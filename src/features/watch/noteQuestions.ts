/** The note's heading that collects answers from the AI. */
export const QUESTIONS_HEADING = "## Questions";

/** A question and its answer, as they go into the note. */
export function questionBlock(question: string, answer: string): string {
  const q = question.replace(/\s+/g, " ").trim();
  return `**Q: ${q}**\n\n${answer.trim()}`;
}

/**
 * Adds `block` at the end of the note's `## Questions` section (before the next `#`/`##`
 * heading), or starts that section at the end of the note.
 */
export function addToQuestions(note: string, block: string): string {
  const lines = note.split("\n");
  // Headings inside code blocks don't count
  let inCode = false;
  let start = -1;
  let end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
    if (inCode) continue;
    if (start === -1) {
      if (line.trim().toLowerCase() === QUESTIONS_HEADING.toLowerCase()) start = i;
    } else if (/^#{1,2}\s/.test(line)) {
      end = i;
      break;
    }
  }

  if (start === -1) {
    const body = note.trimEnd();
    return `${body}${body ? "\n\n" : ""}${QUESTIONS_HEADING}\n\n${block}\n`;
  }
  const before = lines.slice(0, end).join("\n").trimEnd();
  const after = lines.slice(end).join("\n");
  return `${before}\n\n${block}\n${after ? `\n${after}` : ""}`;
}
