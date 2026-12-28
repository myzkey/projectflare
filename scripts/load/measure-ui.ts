/**
 * Measures the web app's pages on a local server (headless Chromium, 1280×800), for performance checks with the data
 * of scripts/load/generate.ts (docs/development.md, "Load data"):
 *
 *   node scripts/load/measure-ui.ts --base=http://127.0.0.1:8797 --project=<slug> [--task=<id or key>] [--runs=3] [--out=<file.json>]
 *
 * For each page (overview, list, board, gantt, calendar, report, wiki, my tasks, roadmap, inbox, and with --task the
 * task's own page, as a link opens it): time until it is
 * usable (its main element shown and no API request in flight for 300 ms), long tasks and their blocking time
 * (the sum over 50 ms), the JS heap, the number of DOM elements and the API requests it made (time and size).
 * Then interactions: typing in the search box (list, board), scrolling (list, board, gantt), opening a task and
 * moving a card to another column on the board (changes one task's status).
 *
 * Only for a local server: it signs in as the development user (AUTH_MODE=development) and changes data.
 */
import { writeFileSync } from "node:fs";
import { type Browser, type Locator, type Page, chromium } from "@playwright/test";

function option(name: string, fallback?: string): string {
  const value = process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
  if (value === undefined) throw new Error(`--${name} is required`);
  return value;
}
const base = option("base", "http://127.0.0.1:8797");
const project = option("project");
const task = option("task", "");
const runs = Number(option("runs", "3"));
const out = option("out", "");
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(base)) throw new Error("--base must be a local server");

type ApiCall = { url: string; status: number; ms: number; bytes: number };
type PageResult = {
  view: string;
  usableMs: number;
  longTasks: number;
  blockingMs: number;
  heapMb: number;
  domNodes: number;
  api: ApiCall[];
  error?: string;
};

/** Collects long tasks in the page from its start (buffered), readable as window.__longTasks. */
const longTaskScript = `
  window.__longTasks = [];
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) window.__longTasks.push({ start: entry.startTime, duration: entry.duration });
  }).observe({ type: "longtask", buffered: true });
`;

const views: { view: string; path: string; ready: (page: Page) => Locator }[] = [
  { view: "overview", path: `/projects/${project}`, ready: (page) => page.getByRole("heading").first() },
  { view: "list", path: `/projects/${project}/tasks`, ready: (page) => page.getByRole("searchbox").first() },
  {
    view: "board",
    path: `/projects/${project}/board`,
    ready: (page) => page.getByRole("region", { name: "Todo", exact: true }),
  },
  { view: "gantt", path: `/projects/${project}/gantt`, ready: (page) => page.getByRole("figure").first() },
  { view: "calendar", path: `/projects/${project}/calendar`, ready: (page) => page.getByRole("heading").first() },
  { view: "report", path: `/projects/${project}/report`, ready: (page) => page.getByRole("heading").first() },
  { view: "wiki", path: `/projects/${project}/wiki`, ready: (page) => page.getByRole("heading").first() },
  { view: "myTasks", path: "/my-tasks", ready: (page) => page.getByRole("heading").first() },
  { view: "roadmap", path: "/roadmap", ready: (page) => page.getByRole("heading").first() },
  { view: "inbox", path: "/inbox", ready: (page) => page.getByRole("heading").first() },
];
if (task)
  views.push({
    view: "taskLink",
    path: `/projects/${project}/tasks/${encodeURIComponent(task)}`,
    ready: (page) => page.getByRole("region", { name: "Details" }).first(),
  });

/** Tracks the page's API requests; `quiet()` resolves once none has been in flight for `ms`. */
function trackApi(page: Page) {
  const calls: ApiCall[] = [];
  const started = new Map<object, number>();
  let inFlight = 0;
  let lastChange = Date.now();
  page.on("request", (request) => {
    if (!new URL(request.url()).pathname.startsWith("/api/")) return;
    started.set(request, Date.now());
    inFlight += 1;
    lastChange = Date.now();
  });
  const finish = async (request: import("@playwright/test").Request, failed: boolean) => {
    const at = started.get(request);
    if (at === undefined) return;
    started.delete(request);
    const response = failed ? null : await request.response();
    const bytes = response ? (await response.body().catch(() => Buffer.alloc(0))).length : 0;
    calls.push({ url: request.url().replace(base, ""), status: response?.status() ?? 0, ms: Date.now() - at, bytes });
    inFlight -= 1;
    lastChange = Date.now();
  };
  page.on("requestfinished", (request) => void finish(request, false));
  page.on("requestfailed", (request) => void finish(request, true));
  return {
    calls,
    async quiet(ms = 300, timeout = 60_000) {
      const until = Date.now() + timeout;
      while (Date.now() < until) {
        if (inFlight === 0 && Date.now() - lastChange >= ms) return;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw new Error("API requests still in flight");
    },
    reset() {
      calls.length = 0;
    },
  };
}

async function longTasks(page: Page, since = 0) {
  const entries = await page.evaluate(
    (from) =>
      ((window as unknown as { __longTasks: { start: number; duration: number }[] }).__longTasks ?? []).filter(
        (entry) => entry.start >= from,
      ),
    since,
  );
  return {
    count: entries.length,
    blockingMs: Math.round(entries.reduce((sum, entry) => sum + Math.max(0, entry.duration - 50), 0)),
  };
}

async function heapAndNodes(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send("Performance.enable");
  const { metrics } = await session.send("Performance.getMetrics");
  await session.detach();
  const heap = metrics.find((metric) => metric.name === "JSHeapUsedSize")?.value ?? 0;
  const domNodes = await page.evaluate(() => document.getElementsByTagName("*").length);
  return { heapMb: Math.round((heap / 1_048_576) * 10) / 10, domNodes };
}

async function measureView(browser: Browser, view: (typeof views)[number]): Promise<PageResult> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US" });
  await context.addInitScript(longTaskScript);
  const page = await context.newPage();
  // Warm the browser cache with the app's code, as a returning visitor has it.
  await page.goto(`${base}/projects`, { waitUntil: "networkidle" });
  const api = trackApi(page);
  api.reset();
  const start = Date.now();
  try {
    await page.goto(`${base}${view.path}`, { waitUntil: "commit" });
    await view.ready(page).waitFor({ state: "visible", timeout: 60_000 });
    await api.quiet();
    const usableMs = Date.now() - start - 300;
    const tasks = await longTasks(page);
    return {
      view: view.view,
      usableMs,
      longTasks: tasks.count,
      blockingMs: tasks.blockingMs,
      ...(await heapAndNodes(page)),
      api: [...api.calls],
    };
  } catch (error) {
    return {
      view: view.view,
      usableMs: Date.now() - start,
      longTasks: 0,
      blockingMs: 0,
      heapMb: 0,
      domNodes: 0,
      api: [...api.calls],
      error: String(error).slice(0, 300),
    };
  } finally {
    await context.close();
  }
}

type Interaction = { name: string; ms: number; longTasks: number; blockingMs: number; error?: string };

/** Runs `action`, then waits for `done` and two frames; reports the time and the long tasks in between. */
async function timed(page: Page, name: string, action: () => Promise<void>): Promise<Interaction> {
  const since = await page.evaluate(() => performance.now());
  const start = Date.now();
  try {
    await action();
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)))),
    );
    const ms = Date.now() - start;
    const tasks = await longTasks(page, since);
    return { name, ms, longTasks: tasks.count, blockingMs: tasks.blockingMs };
  } catch (error) {
    return { name, ms: Date.now() - start, longTasks: 0, blockingMs: 0, error: String(error).slice(0, 300) };
  }
}

async function scroll(page: Page, target: Locator | null) {
  for (let step = 0; step < 20; step += 1) {
    if (target) await target.hover().catch(() => {});
    await page.mouse.wheel(0, 800);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));
  }
}

async function interactions(browser: Browser): Promise<Interaction[]> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US" });
  await context.addInitScript(longTaskScript);
  const page = await context.newPage();
  const api = trackApi(page);
  const results: Interaction[] = [];
  const settle = () => api.quiet(300);

  await page.goto(`${base}/projects/${project}/tasks`);
  await page.getByRole("searchbox").first().waitFor();
  await settle();
  const search = page.getByRole("searchbox").first();
  results.push(
    await timed(page, "list: type 6 letters in search", async () => {
      await search.click();
      await page.keyboard.type("deploy", { delay: 50 });
    }),
  );
  results.push(await timed(page, "list: clear search", () => search.fill("")));
  results.push(await timed(page, "list: scroll 16,000 px", () => scroll(page, null)));

  await page.goto(`${base}/projects/${project}/board`);
  const todo = page.getByRole("region", { name: "Todo", exact: true });
  const review = page.getByRole("region", { name: "Review", exact: true });
  await todo.waitFor();
  await settle();
  results.push(await timed(page, "board: scroll the Todo column", () => scroll(page, todo)));
  const boardSearch = page.getByRole("searchbox", { name: "Search tasks" });
  results.push(
    await timed(page, "board: type 6 letters in search", async () => {
      await boardSearch.click();
      await page.keyboard.type("deploy", { delay: 50 });
    }),
  );
  await boardSearch.fill("");
  await settle();
  const card = todo.getByRole("article").first();
  const title = ((await card.textContent().catch(() => "")) ?? "").match(/#\d+/)?.[0] ?? "";
  results.push(
    await timed(page, "board: move a card Todo → Review (status change)", async () => {
      await card.dragTo(review);
      await review.getByRole("article").filter({ hasText: title }).first().waitFor({ timeout: 30_000 });
    }),
  );
  await settle().catch(() => {});
  results.push(
    await timed(page, "board: open a task (dialog with its details)", async () => {
      await review.getByRole("article").first().getByRole("button").first().click();
      await page.getByRole("dialog").getByRole("region", { name: "Details" }).waitFor({ timeout: 30_000 });
    }),
  );
  await page.keyboard.press("Escape");

  await page.goto(`${base}/projects/${project}/gantt`);
  const gantt = page.getByRole("figure").first();
  await gantt.waitFor();
  await settle();
  results.push(await timed(page, "gantt: scroll 16,000 px", () => scroll(page, gantt)));
  await context.close();
  return results;
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
};

const browser = await chromium.launch({ headless: true });
const report: Record<string, unknown> = { base, project, runs, at: new Date().toISOString(), views: [] };
const viewSummaries: Record<string, unknown>[] = [];
for (const view of views) {
  const results: PageResult[] = [];
  for (let run = 0; run < runs; run += 1) results.push(await measureView(browser, view));
  const ok = results.filter((result) => !result.error);
  const last = ok.at(-1) ?? results.at(-1)!;
  const summary = {
    view: view.view,
    usableMedianMs: median(ok.map((result) => result.usableMs)),
    usableMaxMs: Math.max(0, ...ok.map((result) => result.usableMs)),
    longTasks: median(ok.map((result) => result.longTasks)),
    blockingMs: median(ok.map((result) => result.blockingMs)),
    heapMb: last.heapMb,
    domNodes: last.domNodes,
    api: last.api.sort((a, b) => b.ms - a.ms).slice(0, 6),
    errors: results.filter((result) => result.error).map((result) => result.error),
  };
  viewSummaries.push(summary);
  console.log(
    JSON.stringify({ ...summary, api: summary.api.map((call) => `${call.ms}ms ${call.bytes}B ${call.url}`) }),
  );
}
report.views = viewSummaries;
report.interactions = await interactions(browser);
console.log(JSON.stringify(report.interactions));
await browser.close();
if (out) writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
