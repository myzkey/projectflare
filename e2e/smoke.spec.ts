import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";

/**
 * Every page of the app, opened by its URL (#288): on the demo project, which has data of every kind, and on a
 * project made for the test, which has none. A page passes when nothing fails while it loads: no console error, no
 * uncaught exception, no API answer of 500 or above, no toast, something rendered, and no translation key shown in
 * place of its text. It does not check what a page shows: the other specs do.
 */

/** What went wrong while a page was used: console errors, uncaught exceptions and failed API answers. */
function watchFailures(page: Page) {
  const failures: string[] = [];
  page.on("console", (message) => {
    // The browser logs every answer of 400 or above: a link to something missing gets a 404 by design, and an answer
    // of 500 or above is caught below with its path.
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
      failures.push(`console: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => failures.push(`page: ${error.message}`));
  page.on("response", (response) => {
    if (response.url().includes("/api/") && response.status() >= 500) {
      failures.push(`${response.request().method()} ${new URL(response.url()).pathname} → ${response.status()}`);
    }
  });
  return failures;
}

/**
 * A translation key shown as text (`tabs.general`, `common:dismiss`): what i18next shows when a key is missing from
 * the locale. Words with a dot inside data (a file name, a host) are told apart by their ending.
 */
const keyLike = /(?<![\w./:-])(?:[a-z][a-zA-Z]*:)?[a-z][a-zA-Z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+(?![\w/:-])/g;
const notKeys =
  /\.(?:md|png|jpe?g|gif|svg|webp|pdf|txt|csv|json|zip|js|ts|tsx|html|dev|com|io|net|org|app|test|local)$/;

async function shownKeys(page: Page) {
  const text = await page.locator("body").innerText();
  return [...new Set(text.match(keyLike) ?? [])].filter((word) => !notKeys.test(word));
}

/** Opens a path, waits until it has loaded what it asks for, and returns what failed on the way. */
async function visit(page: Page, path: string) {
  const failures = watchFailures(page);
  await page.goto(path);
  // Some pages keep a connection open (the inbox's live count): give up waiting after a while, the checks still run.
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
  await expect(page.locator("#root"), `${path} rendered nothing`).not.toBeEmpty();
  const keys = await shownKeys(page);
  // Opening a page shows no toast: a failed request there is the page's to explain (or a bug), not a notice.
  const toasts = await page
    .getByRole("status")
    .filter({ has: page.getByRole("button", { name: "Dismiss" }) })
    .allInnerTexts();
  failures.push(...toasts.map((text) => `toast: ${text.replace(/\s+/g, " ").trim()}`));
  return { failures, keys };
}

const projectPages = [
  "",
  "tasks",
  "tasks?q=zzz-nothing-matches",
  "board",
  "calendar",
  "gantt",
  "report",
  "report?period=week",
  "wiki",
  "wiki?mode=new",
  "ai-activity",
  "tasks/new",
  ...[
    "general",
    "statuses",
    "milestones",
    "categories",
    "templates",
    "recurrences",
    "members",
    "integrations",
    "plugins",
    "import",
    "export",
  ].map((tab) => `settings?tab=${tab}`),
];

const outsidePages = [
  "/projects",
  "/projects/new",
  "/my-tasks",
  "/roadmap",
  "/inbox",
  "/inbox?tab=announcements",
  "/account",
  ...["general", "members", "invitations", "emoji", "system"].map((tab) => `/settings?tab=${tab}`),
];

/** Opens each path in turn and fails once, at the end, with every page that went wrong. */
async function visitAll(page: Page, paths: string[]) {
  const problems: Record<string, string[]> = {};
  for (const path of paths) {
    const { failures, keys } = await visit(page, path);
    const found = [...failures, ...keys.map((key) => `untranslated: ${key}`)];
    if (found.length > 0) problems[path] = found;
  }
  expect(problems).toEqual({});
}

test.describe("every page opens without failing", () => {
  // Many pages in a row: more than one test's usual time.
  test.describe.configure({ timeout: 180_000 });

  test("the pages outside a project", async ({ page }) => {
    await visitAll(page, outsidePages);
  });

  test("the demo project's pages, a task's pages and a wiki page", async ({ page, api, project }) => {
    const [task] = await api.get<{ id: string; taskKey: string }[]>(`/api/projects/${project.id}/tasks`);
    const pages = await api.get<{ id: string }[]>(`/api/projects/${project.id}/wiki`);
    const me = await api.get<{ id: string }>("/api/me");
    expect(task, "the demo project has tasks").toBeTruthy();
    const base = `/projects/${project.slug}`;
    await visitAll(page, [
      ...projectPages.map((path) => (path ? `${base}/${path}` : base)),
      `${base}/tasks/${task.taskKey}`,
      `${base}/tasks/${task.taskKey}/edit`,
      ...(pages[0] ? [`${base}/wiki?wiki=${pages[0].id}`, `${base}/wiki?wiki=${pages[0].id}&mode=edit`] : []),
      `/settings/members/${me.id}`,
    ]);
  });

  test("an empty project's pages", async ({ page, api, unique }) => {
    const project = await api.createProject({ name: unique("E2E smoke empty") });
    const base = `/projects/${project.slug}`;
    await visitAll(
      page,
      projectPages.map((path) => (path ? `${base}/${path}` : base)),
    );
  });

  test("links that lead nowhere: an unknown project, task, wiki page and person", async ({ page, project }) => {
    const base = `/projects/${project.slug}`;
    await visitAll(page, [
      "/projects/no-such-project",
      "/projects/no-such-project/tasks",
      `${base}/tasks/NOPE-999`,
      `${base}/wiki?wiki=no-such-page`,
      "/settings/members/no-such-person",
      "/invite/no-such-token",
    ]);
  });
});
