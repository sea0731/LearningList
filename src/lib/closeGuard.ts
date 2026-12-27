import { getCurrentWindow } from "@tauri-apps/api/window";
import { runBeforeClose } from "./beforeClose";

let installed = false;

/**
 * When the user closes the window: finish the `onBeforeClose` work first, then close.
 * (With a listener, Tauri waits for it and then destroys the window.)
 */
export async function installCloseGuard(): Promise<void> {
  if (installed) return;
  installed = true;
  await getCurrentWindow().onCloseRequested(() => runBeforeClose());
}
