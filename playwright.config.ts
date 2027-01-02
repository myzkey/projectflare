import { defineConfig, devices } from "@playwright/test";

/**
 * The end-to-end tests run against `wrangler dev` on a fresh local database of their own (scripts/e2e/server.ts).
 *   E2E_PORT            the port (default 8788; `pnpm dev` uses 8787)
 *   E2E_REUSE_SERVER=1  use a server already listening on that port instead of starting one
 *   E2E_FRESH_PORT      the port of the second server (default E2E_PORT + 100), see `fresh` below
 */
const port = process.env.E2E_PORT ?? "8788";
const baseURL = `http://127.0.0.1:${port}`;
const freshPort = process.env.E2E_FRESH_PORT ?? String(Number(port) + 100);
const freshURL = `http://127.0.0.1:${freshPort}`;
const ci = Boolean(process.env.CI);
/** Specs that change what every other test sees (e2e/admin.spec.ts turns the instance read-only for a moment). */
const instanceWide = /(admin|recurrence-run)\.spec\.ts$/;
/**
 * Specs of an installation nobody has set up yet (e2e/onboarding.spec.ts walks the owner through the wizard, which
 * renames the organization and removes the sample project). They get a server and database of their own, which the
 * global setup leaves alone, and are not tried again: the walk-through can be done once.
 */
const fresh = /onboarding\.spec\.ts$/;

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
  // A test that passed only on its retry is flaky. On main that fails the run; on a pull request, which may not have
  // caused it, the run stays green and its summary names the test (the github reporter). The report with the trace
  // is uploaded either way (.github/workflows/e2e.yml).
  failOnFlakyTests: process.env.GITHUB_EVENT_NAME === "push",
  reporter: ci ? [["list"], ["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    locale: "en-US",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    // "Copy link" and similar write to the clipboard.
    permissions: ["clipboard-read", "clipboard-write"],
  },
  // Started one after the other, so the second one reuses the app the first one built.
  webServer: [
    {
      command: "node scripts/e2e/server.ts",
      url: `${baseURL}/api/health/live`,
      reuseExistingServer: process.env.E2E_REUSE_SERVER === "1",
      timeout: 180_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      command: "node scripts/e2e/server.ts",
      env: { E2E_PORT: freshPort, E2E_SKIP_BUILD: "1", E2E_SEED: "0" },
      url: `${freshURL}/api/health/live`,
      // Never an earlier one: it would already be set up.
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: "ignore",
      stderr: "pipe",
    },
  ],
  projects: [
    {
      name: "chromium",
      testIgnore: [instanceWide, fresh],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Specs that change the whole instance (read-only mode, announcements) run alone, after all the others, one
      // test at a time (also with --repeat-each). `--no-deps` runs them without the others first.
      name: "instance",
      testMatch: instanceWide,
      dependencies: ["chromium"],
      workers: 1,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "fresh",
      testMatch: fresh,
      retries: 0,
      workers: 1,
      use: { ...devices["Desktop Chrome"], baseURL: freshURL },
    },
  ],
});
