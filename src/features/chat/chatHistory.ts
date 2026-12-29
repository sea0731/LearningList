import type { ChatMessage } from "@/lib/aiCommands";

export interface ChatEntry {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** Why the answer failed or stopped early */
  error?: string;
  note?: string;
  /** The question was asked with the YouTube video attached */
  withVideo?: boolean;
}

/** The chat so far, as Gemini should see it: only questions that got (some) answer. */
export function history(entries: ChatEntry[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  entries.forEach((entry, n) => {
    const answer = entries[n + 1];
    if (entry.role === "user" && answer?.role === "assistant" && answer.text.trim()) {
      out.push({ role: "user", text: entry.text }, { role: "assistant", text: answer.text });
    }
  });
  return out;
}
