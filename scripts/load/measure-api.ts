/**
 * Times the main API endpoints of one project on a local server, for performance checks with the data of
 * scripts/load/generate.ts (docs/development.md, "Load data"):
 *
 *   node scripts/load/measure-api.ts --base=http://127.0.0.1:8797 --project=<slug> [--runs=10] [--delta] [--writes] [--out=<file>]
 *
 * Each endpoint is called --runs times one after another (after one call that is not counted): median, p95 and
 * max of the time the response took to arrive whole, and its size. With --writes it also creates tasks, changes a
 * task's status, changes 100 tasks at once, adds comments and imports 1,000 CSV rows (10 requests of 100): it
 * changes the project's data. With --delta it times the task list's changes (`?changedSince=`) since the cursor of a
 * whole read: with none, after one task's status change and after a change of 100 tasks at once (it changes them
 * too). A response's `x-perf` header, if the Worker sends one (only with temporary
 * instrumentation, never in the app), is summed up as well.
 *
 * Only for a local server: it signs in as the development user (AUTH_MODE=development).
 */
import { writeFileSync } from "node:fs";

function option(name: string, fallback?: string): string {
  const value = process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
  if (value === undefined) throw new Error(`--${name} is required`);
  return value;
}
const base = option("base", "http://127.0.0.1:8797");
const slug = option("project");
const runs = Number(option("runs", "10"));
const out = option("out", "");
const workspaceId = option("workspace", "ws_demo");
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(base)) throw new Error("--base must be a local server");

type Perf = { total?: number; sqlWall?: number; d1?: number; queries?: number; rowsRead?: number };
type Call = { ms: number; bytes: number; status: number; perf: Perf | null; cursor: string | null };

async function call(method: string, path: string, body?: unknown): Promise<Call & { json: unknown }> {
  const start = performance.now();
  const response = await fetch(`${base}${path}`, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const ms = performance.now() - start;
  const header = response.headers.get("x-perf");
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return {
    ms,
    bytes: Buffer.byteLength(text),
    status: response.status,
    perf: header ? (JSON.parse(header) as Perf) : null,
    cursor: response.headers.get("x-task-cursor"),
    json,
  };
}

const quantile = (values: number[], q: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] ?? 0;
};
const round = (value: number) => Math.round(value * 10) / 10;

function summarize(name: string, calls: Call[]) {
  const perfs = calls.map((entry) => entry.perf).filter((perf): perf is Perf => perf !== null);
  const perfMedian = (key: keyof Perf) =>
    perfs.length
      ? round(
          quantile(
            perfs.map((perf) => perf[key] ?? 0),
            0.5,
          ),
        )
      : null;
  const summary = {
    name,
    runs: calls.length,
    status: [...new Set(calls.map((entry) => entry.status))].join("/"),
    medianMs: round(
      quantile(
        calls.map((entry) => entry.ms),
        0.5,
      ),
    ),
    p95Ms: round(
      quantile(
        calls.map((entry) => entry.ms),
        0.95,
      ),
    ),
    maxMs: round(Math.max(...calls.map((entry) => entry.ms))),
    kb: round((calls.at(-1)?.bytes ?? 0) / 1024),
    serverMs: perfMedian("total"),
    sqlMs: perfMedian("sqlWall"),
    d1Ms: perfMedian("d1"),
    queries: perfMedian("queries"),
    rowsRead: perfMedian("rowsRead"),
  };
  console.log(JSON.stringify(summary));
  return summary;
}

async function measure(name: string, method: string, path: string, body?: () => unknown) {
  await call(method, path, body?.());
  const calls: Call[] = [];
  for (let run = 0; run < runs; run += 1) calls.push(await call(method, path, body?.()));
  return summarize(name, calls);
}

const projects = (await call("GET", "/api/projects")).json as { id: string; slug: string }[];
const project = projects.find((entry) => entry.slug === slug);
if (!project) throw new Error(`No project ${slug}`);
const p = project.id;
const taskList = (await call("GET", `/api/projects/${p}/tasks`)).json as { id: string; status: string }[];
const sample = taskList[Math.floor(taskList.length / 2)] ?? taskList[0];
const wiki = (await call("GET", `/api/projects/${p}/wiki`)).json as { id: string }[];
const today = new Date().toISOString().slice(0, 10);
const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
// The report page asks for the open tasks due before the end of the next period (about two weeks for a week).
const dueBefore = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
const reportPath = `/api/projects/${p}/report?from=${encodeURIComponent(weekAgo)}&to=${encodeURIComponent(new Date().toISOString())}`;

const results: unknown[] = [];
const reads: [string, string][] = [
  ["health (baseline)", "/api/health"],
  ["me", "/api/me"],
  ["projects", "/api/projects"],
  ["project tasks (list/board/calendar/gantt)", `/api/projects/${p}/tasks`],
  ["project dependencies (gantt)", `/api/projects/${p}/dependencies`],
  ["project dependencies (edges, the app's chart)", `/api/projects/${p}/dependencies?fields=edges`],
  ["project statuses", `/api/projects/${p}/statuses`],
  ["flow metrics 30d", `/api/projects/${p}/metrics?days=30`],
  ["flow metrics 90d", `/api/projects/${p}/metrics?days=90`],
  ["report 1 week", reportPath],
  ["report 1 week (dueBefore, the report page)", `${reportPath}&dueBefore=${dueBefore}`],
  ["my open tasks", `/api/workspaces/${workspaceId}/tasks?assignee=me&status=open`],
  ["roadmap (any, all, 1000)", `/api/workspaces/${workspaceId}/tasks?assignee=any&status=all&limit=1000`],
  ["task figures (overview)", `/api/workspaces/${workspaceId}/task-figures?today=${today}`],
  ["inbox", `/api/workspaces/${workspaceId}/inbox`],
  ["inbox unread count", `/api/workspaces/${workspaceId}/inbox/unread-count`],
  ["workspace members", `/api/workspaces/${workspaceId}/members`],
  ["project members", `/api/projects/${p}/members`],
  ["audit logs", `/api/workspaces/${workspaceId}/audit-logs`],
  ["wiki tree", `/api/projects/${p}/wiki`],
  ["export rows: tasks 500", `/api/projects/${p}/export/rows?kind=tasks&limit=500`],
  ["export rows: comments 500", `/api/projects/${p}/export/rows?kind=comments&limit=500`],
];
if (sample) {
  reads.push(
    ["task get", `/api/tasks/${sample.id}`],
    ["task relatives (opened by its link)", `/api/tasks/${sample.id}/relatives`],
    ["task comments", `/api/tasks/${sample.id}/comments`],
    ["task timeline", `/api/tasks/${sample.id}/timeline?limit=30`],
    ["task dependencies", `/api/tasks/${sample.id}/dependencies`],
  );
}
if (wiki[0]) reads.push(["wiki page get", `/api/wiki/${wiki.at(-1)?.id ?? wiki[0].id}`]);
for (const [name, path] of reads) results.push(await measure(name, "GET", path));

if (process.argv.includes("--delta") && sample) {
  const cursorNow = async () => (await call("GET", `/api/projects/${p}/tasks`)).cursor;
  /** Times the changes since `since`, and says how many tasks they carried (or that the server asked for a reset). */
  const changes = async (name: string, since: string) => {
    const path = `/api/projects/${p}/tasks?changedSince=${encodeURIComponent(since)}`;
    const answer = (await call("GET", path)).json as { reset?: boolean; tasks?: unknown[] } | null;
    const summary = await measure(name, "GET", path);
    console.log(JSON.stringify({ name, reset: answer?.reset ?? null, tasks: answer?.tasks?.length ?? null }));
    return { ...summary, reset: answer?.reset ?? null, tasks: answer?.tasks?.length ?? null };
  };
  let cursor = await cursorNow();
  if (cursor === null) console.log(JSON.stringify({ name: "task list changes", note: "no cursor (whole reads only)" }));
  else {
    results.push(await changes("task list changes: none", cursor));
    await call("PATCH", `/api/tasks/${sample.id}`, { status: sample.status === "review" ? "in_progress" : "review" });
    results.push(await changes("task list changes: 1 task", cursor));
    cursor = (await cursorNow()) ?? cursor;
    const hundred = taskList.slice(100, 200).map((task) => task.id);
    await call("PATCH", `/api/projects/${p}/tasks`, { taskIds: hundred, patch: { progress: 37 } });
    results.push(await changes("task list changes: 100 tasks", cursor));
  }
}

if (process.argv.includes("--writes") && sample) {
  let n = 0;
  results.push(
    await measure("create task", "POST", `/api/projects/${p}/tasks`, () => ({
      title: `Load write ${Date.now()} ${(n += 1)}`,
    })),
  );
  const statuses = ["in_progress", "review", "todo"];
  let s = 0;
  results.push(
    await measure("task status change", "PATCH", `/api/tasks/${sample.id}`, () => ({
      status: statuses[(s += 1) % statuses.length],
    })),
  );
  const hundred = taskList.slice(0, 100).map((task) => task.id);
  let b = 0;
  results.push(
    await measure("bulk edit 100 tasks (priority)", "PATCH", `/api/projects/${p}/tasks`, () => ({
      taskIds: hundred,
      patch: { priority: ["low", "high", "medium"][(b += 1) % 3] },
    })),
  );
  results.push(
    await measure("add comment", "POST", `/api/tasks/${sample.id}/comments`, () => ({
      body: `Load comment ${Date.now()}`,
    })),
  );
  // CSV import: 1,000 rows in 10 requests of 100, as the import page sends them.
  const importId = `imp_load_${Date.now()}`;
  const calls: Call[] = [];
  for (let page = 0; page < 10; page += 1) {
    const rows = Array.from({ length: 100 }, (_, index) => ({
      line: page * 100 + index + 2,
      title: `Imported ${importId} ${page * 100 + index + 1}`,
      status: "todo",
      priority: "medium",
      tags: "import",
    }));
    calls.push(await call("POST", `/api/projects/${p}/tasks/import`, { importId, dryRun: false, rows }));
  }
  results.push(summarize("CSV import 100 rows/request (×10 = 1,000 rows)", calls));
}

if (out)
  writeFileSync(out, `${JSON.stringify({ base, slug, runs, at: new Date().toISOString(), results }, null, 2)}\n`);
