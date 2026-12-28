// Builds the CLI (packages/cli) into one ESM file, dist/projectflare.js, that runs with `node` alone: no
// node_modules, nothing of the app (docs/cli.md#build). `pnpm build:cli`; the app's own build is vite.config.ts.
import { chmodSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const root = fileURLToPath(new URL("./packages/cli", import.meta.url));
const { version, engines } = JSON.parse(readFileSync(`${root}/package.json`, "utf8")) as {
  version: string;
  engines: { node: string };
};
// The lowest Node.js version the package supports (engines.node, ">=22.12.0") is the syntax target.
const node = /\d+(?:\.\d+)*/.exec(engines.node)?.[0] ?? "22";

export default defineConfig({
  root,
  publicDir: false,
  logLevel: "warn",
  plugins: [
    {
      name: "projectflare-cli-executable",
      // Runnable as ./dist/projectflare.js too, not only through `node` or a package manager's bin link.
      writeBundle: (options) => chmodSync(`${options.dir}/projectflare.js`, 0o755),
    },
  ],
  define: { __PROJECTFLARE_CLI_VERSION__: JSON.stringify(version) },
  build: {
    ssr: "src/bin.ts",
    outDir: "dist",
    emptyOutDir: true,
    target: `node${node}`,
    minify: false,
    sourcemap: false,
    rollupOptions: {
      output: { format: "es", entryFileNames: "projectflare.js" },
    },
  },
  // Bundle every module (there are none outside node: today); only Node.js built-ins stay imports.
  ssr: { target: "node", noExternal: true },
});
