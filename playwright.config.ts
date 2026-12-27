import { defineConfig, devices } from "@playwright/test";

/**
 * The end-to-end tests run against `wrangler dev` on a fresh local database of their own (scripts/e2e/server.ts).
 *   E2E_PORT            the port (default 8788; `pnpm dev` uses 8787)
 *   E2E_REUSE_SERVER=1  use a server already listening on that port instead of starting one
 */
const port = process.env.E2E_PORT ?? "8788";
const baseURL = `http://127.0.0.1:${port}`;
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/support/global-setup.ts",
  timeout: 30_000,
  expect: {
    timeout: 8_000,
  },
  // Every test makes its own data, so the files run in parallel (the tests of one file in order, in one worker).
  fullyParallel: false,
  workers: ci ? 2 : undefined,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    locale: "en-US",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    // "Copy link" and similar write to the clipboard.
    permissions: ["clipboard-read", "clipboard-write"],
  },
  webServer: {
    command: "node scripts/e2e/server.ts",
    url: `${baseURL}/api/health/live`,
    reuseExistingServer: process.env.E2E_REUSE_SERVER === "1",
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
