import { invoke } from "@tauri-apps/api/core";

/**
 * Self-test mode: when the app is started with the environment variable
 * `LEARNINGLIST_SELFTEST_OUT=<file>`, it opens the YouTube test page, runs it, writes the result
 * to that file and closes. Used to check the player without looking at the window.
 */
export function isSelfTestMode(): Promise<boolean> {
  return invoke<boolean>("selftest_mode");
}

/** Writes the report (as JSON) and closes the app. Does nothing outside self-test mode. */
export function reportSelfTest(report: unknown): Promise<void> {
  return invoke("selftest_report", { report });
}
