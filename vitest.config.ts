import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./apps/web/src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
    // The PostgreSQL schema, built once for every test file (see the file).
    globalSetup: ["test/support/postgres-template.ts"],
    // Closes the databases each test opened (see the file).
    setupFiles: ["test/support/setup.ts"],
    coverage: {
      reporter: ["text", "html"],
    },
  },
});
