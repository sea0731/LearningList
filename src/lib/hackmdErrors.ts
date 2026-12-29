import type { HackmdError } from "./hackmdCommands";

export function isHackmdError(e: unknown): e is HackmdError {
  return typeof e === "object" && e !== null && typeof (e as { kind?: unknown }).kind === "string";
}

/** A sentence for the user about what went wrong. */
export function describeHackmdError(e: unknown): string {
  if (!isHackmdError(e)) return String(e);
  switch (e.kind) {
    case "noToken":
      return "HackMD isn't connected. Paste a token in Settings → HackMD.";
    case "invalidToken":
      return `HackMD didn't accept the token (wrong or revoked): ${e.message}`;
    case "notFound":
      return "That HackMD note doesn't exist any more, or this account can't open it.";
    case "rateLimited":
      return "Too many HackMD requests. Try again in a few minutes.";
    case "offline":
      return "HackMD can't be reached. Are you online?";
    case "other":
      return `Something went wrong with HackMD: ${e.message}`;
  }
}
