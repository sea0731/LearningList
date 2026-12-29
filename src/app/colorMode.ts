import { useTheme } from "next-themes";

export type ThemeChoice = "light" | "dark" | "system";

/** Where the choice is kept (localStorage, read before the first paint, so there is no flash). */
export const THEME_STORAGE_KEY = "learninglist-theme";

/** "light" or "dark" as shown right now, for components with their own color mode. */
export function useColorMode(): "light" | "dark" {
  return useTheme().resolvedTheme === "dark" ? "dark" : "light";
}
