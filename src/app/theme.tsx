import type { ReactNode } from "react";
import { ThemeProvider as NextThemes } from "next-themes";
import { THEME_STORAGE_KEY } from "./colorMode";

/** Light, dark, or following Windows; sets the `dark` class on `<html>`. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemes
      attribute="class"
      defaultTheme="system"
      enableSystem
      storageKey={THEME_STORAGE_KEY}
      disableTransitionOnChange
    >
      {children}
    </NextThemes>
  );
}
