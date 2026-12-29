import { invoke } from "@tauri-apps/api/core";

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

/** Typed wrappers around the AI commands. Tests replace this whole module. */
export const aiCommands = {
  keyStatus: () => invoke<KeyStatus>("ai_key_status"),
  /** Checks the key with Gemini first; a wrong key is not saved. */
  saveKey: (key: string) => invoke<KeyStatus>("ai_key_save", { key }),
  removeKey: () => invoke<KeyStatus>("ai_key_remove"),
  models: () => invoke<ModelInfo[]>("ai_models"),
};

export type AiCommands = typeof aiCommands;
