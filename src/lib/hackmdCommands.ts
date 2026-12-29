import { invoke } from "@tauri-apps/api/core";

/** The HackMD account the saved token belongs to. */
export interface HackmdUser {
  name: string;
  userPath: string | null;
}

/** A HackMD note without its text. */
export interface HackmdNoteSummary {
  id: string;
  title: string;
  tags: string[];
  /** Milliseconds since 1970 */
  lastChangedAt: number | null;
  publishLink: string | null;
}

export interface HackmdNote extends HackmdNoteSummary {
  content: string;
}

/** Errors from the Rust `hackmd` module (`src-tauri/src/hackmd.rs`). */
export type HackmdError =
  | { kind: "noToken" }
  | { kind: "invalidToken"; message: string }
  | { kind: "notFound"; message: string }
  | { kind: "rateLimited"; message: string }
  | { kind: "offline"; message: string }
  | { kind: "other"; message: string };

/** Typed wrappers around the HackMD commands. Tests replace this whole module. */
export const hackmdCommands = {
  status: () => invoke<{ connected: boolean }>("hackmd_status"),
  /** Checks the token with HackMD first; a wrong token is not saved. */
  connect: (token: string) => invoke<HackmdUser>("hackmd_connect", { token }),
  disconnect: () => invoke<void>("hackmd_disconnect"),
  me: () => invoke<HackmdUser>("hackmd_me"),
  notes: () => invoke<HackmdNoteSummary[]>("hackmd_notes"),
  note: (id: string) => invoke<HackmdNote>("hackmd_note", { id }),
  create: (content: string) => invoke<HackmdNote>("hackmd_create", { content }),
  update: (id: string, content: string) => invoke<void>("hackmd_update", { id, content }),
};
