import { Channel, invoke } from "@tauri-apps/api/core";

/** Whether a key is saved; the UI never sees more of it than the last 4 characters. */
export interface KeyStatus {
  set: boolean;
  last4: string | null;
}

/** A model the key can use for answers (from Gemini's model list). */
export interface ModelInfo {
  id: string;
  displayName: string;
  inputTokenLimit: number | null;
  outputTokenLimit: number | null;
}

/** Errors from the Rust `ai` module (`src-tauri/src/ai/mod.rs`). */
export type AiError =
  | { kind: "noKey" }
  | { kind: "invalidKey"; message: string }
  | { kind: "rateLimited"; daily: boolean; retryAfterSecs: number | null; message: string }
  | { kind: "overloaded"; message: string }
  | { kind: "blocked"; message: string }
  | { kind: "offline"; message: string }
  | { kind: "other"; message: string };

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  /** A public YouTube video for Gemini to watch with this message (uses a lot of free quota) */
  videoUrl?: string;
}

export interface AskRequest {
  /** Chosen by the caller, to cancel the answer with */
  requestId: string;
  model: string;
  system?: string;
  /** The chat so far, oldest first, ending with the question */
  messages: ChatMessage[];
}

/** What arrives while an answer is written. */
export type AskEvent =
  | { kind: "text"; text: string }
  /** Gemini is busy; one more try after this many seconds */
  | { kind: "retrying"; afterSecs: number };

export interface AskDone {
  /** Gemini's finishReason, e.g. "STOP", or "MAX_TOKENS" when the answer was cut short */
  finishReason: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  /** Stopped with cancel(); the text so far stays */
  cancelled: boolean;
}

/** Typed wrappers around the AI commands. Tests replace this whole module. */
export const aiCommands = {
  keyStatus: () => invoke<KeyStatus>("ai_key_status"),
  /** Checks the key with Gemini first; a wrong key is not saved. */
  saveKey: (key: string) => invoke<KeyStatus>("ai_key_save", { key }),
  removeKey: () => invoke<KeyStatus>("ai_key_remove"),
  models: () => invoke<ModelInfo[]>("ai_models"),
  /** Streams an answer to onEvent; resolves when it ends, rejects with an AiError. */
  ask: (request: AskRequest, onEvent: (event: AskEvent) => void) => {
    const channel = new Channel<AskEvent>(onEvent);
    return invoke<AskDone>("ai_ask", { request, onEvent: channel });
  },
  cancel: (requestId: string) => invoke<void>("ai_cancel", { requestId }),
};

export type AiCommands = typeof aiCommands;
