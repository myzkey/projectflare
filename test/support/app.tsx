/**
 * The React app against a mocked API, for the page tests (test/frontend-app-*.test.tsx):
 *   beforeAll(preloadApp, 60_000);
 *   beforeEach(() => stubAppApi());
 *   afterEach(resetApp);
 *   it("...", async () => { setOverrides({ "/api/projects/prj_1/tasks": [] }); render(<App />); ... });
 * A request the server refuses: setOverrides({ "PATCH /api/tasks/tsk_1": () => reply({ error: "forbidden" }, 403) }).
 * Tests with an API of their own pass stubApi a function that answers what it knows (and undefined for the rest).
 */
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import { preloadPages } from "@/shared/lib";
import { preloadMarkdownEditor, preloadMarkdownView } from "../../packages/ui/src";
import { relativesFrom } from "./task-relatives";

/**
 * Compiles the pages that load on demand, for a file's beforeAll. Done once: otherwise the test that opens a page
 * first pays for it, and the app's idle prefetch (after 2 s in jsdom) compiles every page in the middle of a test,
 * which under a loaded full run took the first tests past their 5 s timeout. The Markdown editor and renderer
 * (React.lazy in @projectflare/ui) load on demand too, so they are compiled here as well (see
 * task-detail-panel.test.tsx).
 */
export const preloadApp = () => Promise.all([preloadPages(), preloadMarkdownEditor(), preloadMarkdownView()]);

/** Makes a fixture and everything in it read-only: a test that changed it would change it for the tests after it. */
function frozen<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) frozen(inner);
  }
  return value;
}

/** The mocked API's answers, by path. Read-only: a test answers differently with setOverrides. */
export const responses: Readonly<Record<string, unknown>> = frozen({
  "/api/me": { id: "usr_1", name: "Local User", email: "local@example.com", group: null },
  "/api/workspaces": [{ id: "ws_demo", name: "Demo Workspace", my_role: "owner" }],
  // An organization already set up, with nothing left to do: no walk-through, list or welcome.
  "/api/workspaces/ws_demo/onboarding": {
    onboarded: true,
    checklistDismissed: true,
    welcomed: true,
    sampleProjectId: null,
    steps: { project: true, invite: true, updates: null },
  },
  "/api/workspaces/ws_demo/projects": [
    {
      id: "prj_1",
      workspace_id: "ws_demo",
      my_role: "admin",
      name: "Cloudflare Native MVP",
      slug: "mvp",
      description: "A real project dashboard",
      status: "active",
      starts_on: "2026-06-01",
      due_on: "2026-07-15",
      github_repository_url: null,
    },
  ],
  "/api/plugins/catalog": [
    {
      id: "projectflare-demo-plugin",
      name: "ProjectFlare Demo Plugin",
      version: "0.1.0",
      description: "A first-party sample plugin",
      entrypoint: "builtin:projectflare-demo-plugin",
      capabilities: ["routes:register", "hooks.lifecycle:register", "storage:kv"],
      hooks: ["plugin:install"],
      routes: [{ name: "status", method: "POST", description: "Status route" }],
      storage: [{ name: "kv", indexes: ["key"] }],
    },
  ],
  "/api/workspaces/ws_demo/plugins": [
    {
      workspace_id: "ws_demo",
      plugin_id: "projectflare-demo-plugin",
      version: "0.1.0",
      enabled: 1,
      capabilities_json: '["routes:register","hooks.lifecycle:register","storage:kv"]',
      settings_json: null,
      installed_at: "2026-06-12T00:00:00.000Z",
      updated_at: "2026-06-12T00:00:00.000Z",
      descriptor: {
        id: "projectflare-demo-plugin",
        name: "ProjectFlare Demo Plugin",
        version: "0.1.0",
        description: "A first-party sample plugin",
        entrypoint: "builtin:projectflare-demo-plugin",
        capabilities: ["routes:register", "hooks.lifecycle:register", "storage:kv"],
      },
    },
  ],
  "/api/workspaces/ws_demo/plugins/projectflare-demo-plugin/routes/status": {
    plugin: { id: "projectflare-demo-plugin", enabled: true },
    workspaceId: "ws_demo",
    input: { projectId: "prj_1" },
  },
  "/api/projects/prj_1/statuses": [
    {
      id: "todo",
      project_id: "prj_1",
      name: "Todo",
      color: "#64748b",
      position: 1,
      is_done: 0,
      is_archived: 0,
      is_review: 0,
      created_at: "2026-06-12T00:00:00.000Z",
      updated_at: "2026-06-12T00:00:00.000Z",
    },
    {
      id: "in_progress",
      project_id: "prj_1",
      name: "In Progress",
      color: "#2563eb",
      position: 2,
      is_done: 0,
      is_archived: 0,
      is_review: 0,
      created_at: "2026-06-12T00:00:00.000Z",
      updated_at: "2026-06-12T00:00:00.000Z",
    },
    {
      id: "done",
      project_id: "prj_1",
      name: "Done",
      color: "#16a34a",
      position: 3,
      is_done: 1,
      is_archived: 0,
      is_review: 0,
      created_at: "2026-06-12T00:00:00.000Z",
      updated_at: "2026-06-12T00:00:00.000Z",
    },
  ],
  "/api/projects/prj_1/tasks": [
    {
      id: "tsk_1",
      project_id: "prj_1",
      title: "Design React shell",
      description: "Replace inline HTML with Vite assets",
      status: "in_progress",
      priority: "high",
      assignee_user_id: "usr_1",
      assignee_name: "Local User",
      parent_task_id: null,
      category_id: "cat_product",
      milestone_id: "ms_mvp",
      tags: ["react", "ui"],
      starts_on: "2026-06-10",
      due_on: "2026-06-18",
      progress: 60,
      source: "app",
    },
    {
      id: "tsk_2",
      project_id: "prj_1",
      title: "Wire child tasks",
      description: "Nest related work under a parent",
      status: "todo",
      priority: "medium",
      assignee_user_id: null,
      assignee_name: null,
      parent_task_id: "tsk_1",
      category_id: "cat_product",
      milestone_id: "ms_mvp",
      tags: ["nesting"],
      starts_on: null,
      due_on: null,
      progress: 10,
      source: "app",
    },
  ],
  // The list names categories and milestones by id; the app reads their names and colours from these.
  "/api/projects/prj_1/categories": [{ id: "cat_product", project_id: "prj_1", name: "Product", color: "#16a34a" }],
  "/api/projects/prj_1/milestones": [{ id: "ms_mvp", project_id: "prj_1", name: "MVP", due_on: "2026-07-15" }],
  "/api/projects/prj_1/dependencies": [],
  "/api/tasks/tsk_1/history": [],
  "/api/projects/prj_1/metrics": {
    days: 30,
    since: "2026-05-12 00:00:00",
    completedCount: 0,
    medianLeadTimeHours: null,
    medianCycleTimeHours: null,
    reworkCount: 0,
    hoursInStatus: {},
    throughput: [],
  },
  // The app lists pages with what the tree shows (id, parent, title, revision) and reads the open page on its own.
  "/api/projects/prj_1/wiki": [{ id: "wiki_1", parent_page_id: null, title: "Architecture", revision: 1 }],
  "/api/wiki/wiki_1": {
    id: "wiki_1",
    project_id: "prj_1",
    title: "Architecture",
    slug: "architecture",
    body_markdown: "# Architecture",
    updated_at: "2026-06-11T00:00:00.000Z",
  },
  "/api/workspaces/ws_demo/github/repositories": [],
  "/api/workspaces/ws_demo/github/webhook": { id: null, path: null, url: null, configured: false, created_at: null },
  "/api/projects/prj_1/github/events": [],
  "/api/projects/prj_1/webhook-endpoints": [],
  "/api/projects/prj_1/notification-channels": [],
  "/api/projects/prj_1/notifications": [],
  "/api/tasks/tsk_1/comments": [],
  "/api/tasks/tsk_1/timeline": [],
  "/api/wiki/wiki_1/revisions": [],
});

/**
 * The moment the page tests run at: a day within the mocked project's period (2026-06-01 to 2026-07-15), after the
 * mocked task's due date (2026-06-18). What is overdue, due soon or on today's calendar then stays the same whenever
 * the tests are run.
 */
const appNow = new Date(2026, 5, 24, 12);

/**
 * Sets the clock to `appNow` (only the date: timers run as usual). stubAppApi does it; a test that moved the clock
 * or its timers itself (vi.useFakeTimers, vi.useRealTimers) calls it to go on at `appNow`.
 */
export function fixAppDate() {
  vi.useFakeTimers({ toFake: ["Date"], now: appNow });
}

/**
 * Per-test replacements for the mocked API responses, by path or by "METHOD path" (a function gets the request).
 * Set with setOverrides only, so that resetApp forgets them all.
 */
const overrides: Record<string, unknown> = {};

/** Replaces the overrides (a copy: changing them later leaves `next` as it was). */
export function setOverrides(next: Record<string, unknown>) {
  for (const key of Object.keys(overrides)) delete overrides[key];
  Object.assign(overrides, next);
}

/** A task read on its own (GET /api/tasks/:taskId) and the tasks around it, from the project's list as mocked. */
function ownTask(url: string) {
  // An override that is a function answers the list's own reads only.
  const listed = overrides["/api/projects/prj_1/tasks"];
  const list = (Array.isArray(listed) ? listed : responses["/api/projects/prj_1/tasks"]) as Parameters<
    typeof relativesFrom
  >[0];
  const relatives = /^\/api\/tasks\/([^/]+)\/relatives$/.exec(url);
  if (relatives) return relativesFrom(list, relatives[1]);
  const own = /^\/api\/tasks\/([^/]+)$/.exec(url);
  return own ? (list.find((task) => task.id === own[1]) ?? null) : null;
}

export const people = frozen({
  "/api/workspaces/ws_demo/members": [
    { user_id: "usr_1", email: "local@example.com", name: "Local User", role: "owner", created_at: "2026-06-01" },
    { user_id: "usr_2", email: "dev@example.com", name: "Dev", role: "member", created_at: "2026-06-02" },
  ],
  "/api/workspaces/ws_demo/invitations": [
    {
      id: "inv_1",
      workspace_id: "ws_demo",
      email: "new@example.com",
      role: "member",
      project_id: null,
      project_role: null,
      invited_by_name: "Local User",
      expires_at: "2026-12-15T00:00:00.000Z",
      created_at: "2026-12-08T00:00:00.000Z",
    },
  ],
  "/api/projects/prj_1/members": [
    {
      user_id: "usr_1",
      email: "local@example.com",
      name: "Local User",
      role: "admin",
      workspace_role: "owner",
      created_at: "2026-06-01",
    },
    {
      user_id: "usr_2",
      email: "dev@example.com",
      name: "Dev",
      role: "viewer",
      workspace_role: "member",
      created_at: "2026-06-02",
    },
  ],
});

/** Opens a project from the list in the sidebar (in any language). */
export function switchProject(name: string) {
  const list = screen
    .getAllByRole("navigation")
    .find((nav) => /^(Projects|プロジェクト|المشاريع)$/.test(nav.getAttribute("aria-label") ?? ""));
  if (!list) throw new Error("no project list");
  fireEvent.click(within(list).getByRole("button", { name: new RegExp(`^${name}`) }));
}

/** A JSON response, as the API sends it. */
export const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** The path a request goes to, without the origin or the query. */
function requestPath(input: RequestInfo | URL) {
  const path = typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
  return (path.startsWith("http") ? new URL(path).pathname : path).split("?")[0];
}

type Answer = (url: string, init: RequestInit | undefined) => Response | undefined | Promise<Response | undefined>;

/**
 * Mocks fetch: `answer` replies to what it knows; anything else gets `responses`, or 404. Also window.scrollTo, which
 * jsdom does not have (it logs "Not implemented" on every page change): a test reads its calls from the mock.
 */
export function stubApi(answer: Answer = () => undefined) {
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestPath(input);
      const answered = await answer(url, init);
      if (answered) return answered;
      const body = responses[url];
      return body ? reply(body) : reply({ error: "not_found" }, 404);
    }),
  );
}

/**
 * The page tests' API: the overrides first ("METHOD path", then the path alone for anything but an update); an update
 * without one echoes the patch back (as the API does with the saved task). An override that is a function is given
 * the request and may be slow (a promise); one that gives a Response (`reply(body, status)`) answers with it as it
 * is, which is how a test refuses a request.
 */
export function stubAppApi() {
  fixAppDate();
  localStorage.clear();
  localStorage.setItem("projectflare.locale", "en");
  stubApi(async (url, init) => {
    const method = init?.method ?? "GET";
    const response = overrides[`${method} ${url}`] ?? (method === "PATCH" ? undefined : overrides[url]);
    if (response === undefined && method === "PATCH") {
      const patch = JSON.parse(String(init?.body ?? "{}"));
      return reply({ id: url.split("/").pop(), ...patch });
    }
    const body = typeof response === "function" ? await response(init) : (response ?? responses[url] ?? ownTask(url));
    if (body instanceof Response) return body;
    return body ? reply(body) : reply({ error: "not_found" }, 404);
  });
}

/** After each test: unmounts the app, and forgets the overrides, the mocks, the clock, the URL and what was stored. */
export function resetApp() {
  setOverrides({});
  cleanup();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  localStorage.clear();
}
