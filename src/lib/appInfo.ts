import { invoke } from "@tauri-apps/api/core";

export interface AppInfo {
  name: string;
  version: string;
}

/** Asks the Rust side for the app's name and version (command `app_info`). */
export function getAppInfo(): Promise<AppInfo> {
  return invoke<AppInfo>("app_info");
}
