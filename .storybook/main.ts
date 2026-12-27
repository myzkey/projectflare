import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { StorybookConfig } from "@storybook/react-vite";
import { mergeConfig } from "vite";

/** The component catalogue of packages/ui and apps/web (docs/development.md, "Component catalogue"). */
const config: StorybookConfig = {
  stories: ["../packages/ui/src/**/*.stories.tsx", "../apps/web/src/**/*.stories.tsx"],
  framework: {
    name: "@storybook/react-vite",
    // The root vite.config.ts builds the app (root apps/web, its proxy and output): it is not loaded here.
    options: { builder: { viteConfigPath: null } },
  },
  // MSW's service worker (pnpm exec msw init): served by the catalogue only, never shipped with the app.
  staticDirs: ["./public"],
  core: { disableTelemetry: true },
  viteFinal: (viteConfig) =>
    mergeConfig(viteConfig, {
      plugins: [react(), tailwindcss()],
      resolve: { alias: { "@": fileURLToPath(new URL("../apps/web/src", import.meta.url)) } },
    }),
};

export default config;
