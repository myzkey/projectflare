import { randomBytes } from "node:crypto";
import { test as base } from "@playwright/test";
import { Api, type Project, seededProject } from "./api";
import { App } from "./app";

type Fixtures = {
  /** Arranges data through the REST API (see api.ts). */
  api: Api;
  /** The app shell of `page`: navigation, opening a project, the toast. */
  app: App;
  /** The demo project "Cloudflare Native MVP" (not opened: arrange data first, then `app.openProject(project)`). */
  project: Project;
  /** The demo project, with its overview open when the test starts (for tests that arrange nothing by API). */
  projectPage: Project;
  /** A name no other test (or retry) uses: `unique("E2E task")` → "E2E task 3f9a1c2b". */
  unique: (prefix: string) => string;
};

/**
 * The end-to-end tests' `test`: English UI, the demo project, per-test names and API helpers.
 *
 *   import { expect, test } from "./support/fixtures";
 *   test("…", async ({ page, app, api, project, unique }) => {
 *     const task = await api.createTask(project.id, { title: unique("E2E task") });
 *     await app.openProject(project, "tasks");
 *   });
 *
 * Every test makes its own data and must not depend on another test or on the order they run in. The app caches
 * what it has loaded, so arrange data through `api` before opening a page (or reload it after).
 */
export const test = base.extend<Fixtures>({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      // Only the first load: a test that changes the language keeps its choice across reloads.
      if (!sessionStorage.getItem("e2e.locale")) {
        localStorage.setItem("projectflare.locale", "en");
        sessionStorage.setItem("e2e.locale", "en");
      }
    });
    await use(page);
  },
  api: async ({ request }, use) => {
    await use(new Api(request));
  },
  app: async ({ page }, use) => {
    await use(new App(page));
  },
  project: async ({}, use) => {
    await use(seededProject);
  },
  projectPage: async ({ app, project }, use) => {
    await app.openProject(project);
    await use(project);
  },
  unique: async ({}, use) => {
    await use((prefix) => `${prefix} ${randomBytes(4).toString("hex")}`);
  },
});

export { expect } from "@playwright/test";
