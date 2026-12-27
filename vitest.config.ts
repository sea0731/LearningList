import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.ts";

export default defineConfig((env) =>
  mergeConfig(viteConfig(env), {
    test: {
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      include: ["src/**/*.test.{ts,tsx}"],
      // The Markdown editor imports its CSS files; Vite has to handle those, not Node
      server: { deps: { inline: [/@uiw\//] } },
    },
  }),
);
