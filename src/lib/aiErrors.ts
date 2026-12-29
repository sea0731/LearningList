import type { AiError, ModelInfo } from "./aiCommands";

export function isAiError(e: unknown): e is AiError {
  return typeof e === "object" && e !== null && typeof (e as { kind?: unknown }).kind === "string";
}

/** A sentence for the user about what went wrong. */
export function describeAiError(e: unknown): string {
  if (!isAiError(e)) return String(e);
  switch (e.kind) {
    case "noKey":
      return "No Gemini API key yet. Add one in Settings → AI assistant.";
    case "invalidKey":
      return `Gemini didn't accept the key: ${e.message}`;
    case "rateLimited":
      return e.daily
        ? "The free daily limit for this model is used up. It resets at midnight Pacific time (or pick another model in Settings)."
        : `Too many questions in a short time. Try again${e.retryAfterSecs ? ` in ${e.retryAfterSecs} s` : " in a minute"}.`;
    case "overloaded":
      return "Gemini is busy right now. Try again in a moment.";
    case "blocked":
      return `Gemini's safety filter stopped this answer: ${e.message}`;
    case "offline":
      return "Gemini can't be reached. Are you online?";
    case "other":
      return `Something went wrong: ${e.message}`;
  }
}

/** Order for the model list: stable Flash models first (free and fast), previews and Pro last. */
export function sortModels(models: ModelInfo[]): ModelInfo[] {
  const rank = (m: ModelInfo) => {
    const id = m.id.toLowerCase();
    let r = id.includes("flash") ? 0 : id.includes("pro") ? 2 : 1;
    if (/preview|exp/.test(id)) r += 3;
    if (/tts|image|audio|live|embedding|robotics|computer/.test(id)) r += 10;
    return r;
  };
  return [...models].sort(
    (a, b) => rank(a) - rank(b) || b.id.localeCompare(a.id, undefined, { numeric: true }),
  );
}
