/**
 * Loads large volumes of made-up data into a LOCAL D1 database, for performance and capacity checks
 * (docs/development.md, "Load data"; results in docs/reviews/capacity-2026-12-28.md).
 *
 *   node scripts/load/generate.ts --persist-to=.wrangler/capacity-8797 --projects=1 --tasks=10000 --comments=3
 *
 * It adds new projects to the demo organization (`ws_demo` of `pnpm db:seed:local`, so run the seed first), with
 * new people, tasks (task_key numbers 1..n, subtasks, statuses, assignees, categories, milestones, dates, tags),
 * their history (task_events: created and status changes), comments, dependencies, wiki pages and inbox items for
 * local@example.com. Rows are made the way the app stores them, but written directly with SQL: no use case runs,
 * so the app's limits are not checked. Going past them (10,000 tasks or wiki pages, 5,000 dependencies a project)
 * needs --beyond-limits.
 *
 * Only a local database is ever written (`wrangler d1 execute --local`), and --persist-to is required so that the
 * database of `pnpm dev` (.wrangler/state) is not filled by mistake. --sql-only writes the SQL and stops.
 *
 * Options (per project unless said otherwise):
 *   --projects=1  --tasks=1000  --comments=2 (per task)  --events=2 (status changes per task, at most 4)
 *   --wiki=0 (pages)  --wiki-revisions=1 (per page)  --dependencies=0  --members=20 (new people, in total)
 *   --inbox=0 (items for local@example.com, in total)  --run=<name> (prefix of ids and keys; default: a timestamp)
 *   --seed=1 (random seed)  --beyond-limits  --sql-only
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { nameKey } from "../../packages/core/src/domain/names.ts";
import { defaultTaskStatuses } from "../../packages/core/src/domain/task-status.ts";
import { userId } from "../seed/build-seed-sql.ts";

const workspaceId = "ws_demo";
const localUserId = userId("local@example.com");
/** The app's own limits (docs/limits.md); only --beyond-limits goes past them. */
const appLimits = { tasks: 10_000, wiki: 10_000, dependencies: 5_000 };
/** Below D1's 100 KB statement limit. */
const maxStatementBytes = 80_000;

function option(name: string): string | undefined {
  return process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
}
function count(name: string, fallback: number): number {
  const value = option(name);
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) throw new Error(`--${name} must be a whole number ≥ 0`);
  return parsed;
}

const persistTo = option("persist-to");
if (!persistTo || persistTo.replace(/\/$/, "") === ".wrangler/state") {
  console.error("Give --persist-to=<dir> of a separate local state (never .wrangler/state, the database of pnpm dev).");
  process.exit(1);
}
const settings = {
  projects: count("projects", 1),
  tasks: count("tasks", 1000),
  comments: count("comments", 2),
  events: Math.min(4, count("events", 2)),
  wiki: count("wiki", 0),
  wikiRevisions: Math.max(1, count("wiki-revisions", 1)),
  dependencies: count("dependencies", 0),
  members: count("members", 20),
  inbox: count("inbox", 0),
};
const run = (option("run") ?? Date.now().toString(36)).replace(/[^a-z0-9]/gi, "").toLowerCase();
const beyondLimits = process.argv.includes("--beyond-limits");
for (const [name, max] of Object.entries(appLimits)) {
  const value = settings[name as keyof typeof appLimits];
  if (value > max && !beyondLimits) {
    console.error(`--${name}=${value} is past the app's limit of ${max} a project; add --beyond-limits to insert it.`);
    process.exit(1);
  }
}

// A small deterministic random generator (mulberry32), so a run with the same options makes the same data.
let state = count("seed", 1) >>> 0;
function random(): number {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
}
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));

const words =
  "api board cache design deploy docs export filter gantt import inbox index login mobile metrics migration onboarding performance queue release report review search settings sync test upload wiki worker 検索 画面 修正 対応 調査 設計 実装 確認".split(
    " ",
  );
const sentence = (length: number) => Array.from({ length }, () => pick(words)).join(" ");
const paragraph = (characters: number) => {
  let text = "";
  while (text.length < characters) text += `${sentence(between(6, 14))}. `;
  return text.slice(0, characters);
};

const now = Date.now();
const day = 86_400_000;
const isoAt = (time: number) => new Date(time).toISOString();
const sqlTimeAt = (time: number) => isoAt(time).replace("T", " ").slice(0, 19);
const dateAt = (time: number) => isoAt(time).slice(0, 10);

type Value = string | number | null;
function sql(value: Value): string {
  if (value === null) return "NULL";
  if (typeof value === "number") return String(value);
  return `'${value.replaceAll("'", "''")}'`;
}

/** Multi-row INSERTs of one table, each statement under maxStatementBytes; written out table by table. */
class Inserts {
  private rows: string[] = [];
  private bytes = 200;
  rowCount = 0;
  readonly statements: string[] = [];
  private readonly table: string;
  private readonly columns: string[];
  constructor(table: string, columns: string[]) {
    this.table = table;
    this.columns = columns;
  }
  add(row: Value[]) {
    const values = `(${row.map(sql).join(",")})`;
    const bytes = Buffer.byteLength(values) + 2;
    if (this.bytes + bytes > maxStatementBytes) this.flush();
    this.rows.push(values);
    this.bytes += bytes;
    this.rowCount += 1;
  }
  flush() {
    if (!this.rows.length) return;
    this.statements.push(`INSERT INTO ${this.table} (${this.columns.join(",")}) VALUES\n${this.rows.join(",\n")};`);
    this.rows = [];
    this.bytes = 200;
  }
}

const out: string[] = [`-- Generated by scripts/load/generate.ts, run ${run}: ${JSON.stringify(settings)}`];
const table = (name: string, columns: string) => new Inserts(name, columns.split(","));

// People: new members of the organization, each in every new project (editors).
const users = table("users", "id,email,name");
const workspaceMembers = table("workspace_members", "workspace_id,user_id,role");
const memberIds: string[] = [];
for (let n = 1; n <= settings.members; n += 1) {
  const id = `usr_load_${run}_${n}`;
  memberIds.push(id);
  users.add([id, `load-${run}-${n}@example.com`, `Load ${run} ${n}`]);
  workspaceMembers.add([workspaceId, id, "member"]);
}

const projects = table(
  "projects",
  "id,workspace_id,name,slug,key,description,status,starts_on,due_on,last_task_number",
);
const statuses = table("task_statuses", "id,project_id,name,color,position,is_done,is_archived,is_review");
const projectMembers = table("project_members", "project_id,user_id,role");
const categories = table("task_categories", "id,project_id,name,name_key,color");
const milestones = table("task_milestones", "id,project_id,name,name_key,due_on");
const tasks = table(
  "tasks",
  "id,project_id,title,description,status,priority,assignee_user_id,category_id,milestone_id,starts_on,due_on,progress,parent_task_id,tags_json,source,created_at,updated_at,completed_at,number",
);
const events = table(
  "task_events",
  "id,task_id,project_id,field,old_value_json,new_value_json,actor_user_id,actor_type,source,operation_id,automation_depth,occurred_at",
);
const comments = table("task_comments", "id,task_id,author_user_id,body,created_at,updated_at");
const dependencies = table("task_dependencies", "task_id,depends_on_task_id");
const wikiPages = table(
  "wiki_pages",
  "id,project_id,parent_page_id,title,slug,body_markdown,created_by_user_id,updated_by_user_id,created_at,updated_at,revision,position",
);
const wikiRevisions = table(
  "wiki_revisions",
  "id,wiki_page_id,body_markdown,author_user_id,created_at,revision_number,title",
);
const inbox = table(
  "inbox_notifications",
  "id,workspace_id,user_id,kind,project_id,task_id,comment_id,actor_user_id,excerpt,read_at,created_at",
);

const flow = ["todo", "in_progress", "review", "done"] as const;
const priorities = ["low", "medium", "high", "urgent"] as const;
const people = [localUserId, ...memberIds];
/** Tasks that can carry inbox items: [projectId, taskId, commentId | null]. */
const inboxTargets: [string, string, string | null][] = [];

for (let p = 1; p <= settings.projects; p += 1) {
  const projectId = `prj_load_${run}_${p}`;
  const key = `L${run.slice(-4).toUpperCase()}${p}`.slice(0, 10);
  projects.add([
    projectId,
    workspaceId,
    `Load ${run} #${p} (${settings.tasks} tasks)`,
    `load-${run}-${p}`,
    key,
    "Made by scripts/load/generate.ts",
    "active",
    dateAt(now - 180 * day),
    dateAt(now + 180 * day),
    settings.tasks,
  ]);
  for (const status of defaultTaskStatuses()) {
    statuses.add([
      status.id,
      projectId,
      status.name,
      status.color,
      status.position,
      status.isDone ? 1 : 0,
      status.isArchived ? 1 : 0,
      status.isReview ? 1 : 0,
    ]);
  }
  for (const member of memberIds) projectMembers.add([projectId, member, "editor"]);
  const categoryIds = ["Backend", "Frontend", "Design", "Ops", "Docs"].map((name, n) => {
    const id = `cat_load_${run}_${p}_${n}`;
    categories.add([id, projectId, name, nameKey(name), pick(["#2563eb", "#db2777", "#16a34a", "#9333ea"])]);
    return id;
  });
  const milestoneIds = Array.from({ length: 6 }, (_, n) => {
    const id = `ms_load_${run}_${p}_${n}`;
    const name = `Milestone ${n + 1}`;
    milestones.add([id, projectId, name, nameKey(name), dateAt(now + (n - 2) * 30 * day)]);
    return id;
  });

  const taskIds: string[] = [];
  for (let n = 1; n <= settings.tasks; n += 1) {
    const id = `tsk_load_${run}_${p}_${n}`;
    // 8% archived, then todo / in progress / review / done.
    const open = random() < 0.08 ? null : pick([...flow, "done", "todo"] as const);
    const status = open ?? "archived";
    const steps = open ? Math.min(settings.events, flow.indexOf(open)) : settings.events;
    const created = now - between(5, 365) * day - between(0, 86_399) * 1000;
    const start = created + between(0, 20) * day;
    const hasDates = random() < 0.8;
    // A tenth are subtasks of a task made before them (not itself a subtask: two levels).
    const parent = n > 10 && random() < 0.1 ? pick(taskIds) : undefined;
    const assignee = random() < 0.25 ? localUserId : random() < 0.85 ? pick(people) : null;
    const tags = random() < 0.4 ? JSON.stringify([pick(["bug", "feature", "chore", "ux", "infra"])]) : "[]";
    const done = status === "done";
    const lastChange = created + (steps + 1) * between(1, 5) * day;
    tasks.add([
      id,
      projectId,
      `${sentence(between(3, 8))} #${n}`,
      random() < 0.5 ? paragraph(between(80, 600)) : null,
      status,
      pick(priorities),
      assignee,
      random() < 0.7 ? pick(categoryIds) : null,
      random() < 0.5 ? pick(milestoneIds) : null,
      hasDates ? dateAt(start) : null,
      hasDates ? dateAt(start + between(1, 30) * day) : null,
      done ? 100 : status === "todo" ? 0 : between(10, 90),
      parent ?? null,
      tags,
      "load",
      sqlTimeAt(created),
      sqlTimeAt(Math.min(now, lastChange)),
      done ? isoAt(Math.min(now, lastChange)) : null,
      n,
    ]);
    if (!parent) taskIds.push(id);
    const actor = assignee ?? localUserId;
    const event = (index: number, field: string, from: unknown, to: unknown, at: number) =>
      events.add([
        `evt_load_${run}_${p}_${n}_${index}`,
        id,
        projectId,
        field,
        from === null ? null : JSON.stringify(from),
        JSON.stringify(to),
        actor,
        "user",
        "ui",
        `op_load_${run}_${p}_${n}_${index}`,
        0,
        isoAt(at),
      ]);
    event(0, "created", null, { title: `#${n}`, status: "todo" }, created);
    let from = "todo";
    for (let step = 1; step <= steps; step += 1) {
      const to = status === "archived" && step === steps ? "archived" : (flow[step] ?? "done");
      event(step, "status", from, to, Math.min(now, created + step * between(1, 5) * day));
      from = to;
    }
    for (let c = 1; c <= settings.comments; c += 1) {
      const commentId = `comment_load_${run}_${p}_${n}_${c}`;
      const at = sqlTimeAt(Math.min(now, created + c * between(1, 3) * day));
      comments.add([commentId, id, pick(people), paragraph(between(40, 300)), at, at]);
      if (c === 1 && inboxTargets.length < settings.inbox) inboxTargets.push([projectId, id, commentId]);
    }
    if (!settings.comments && inboxTargets.length < settings.inbox) inboxTargets.push([projectId, id, null]);
  }

  // Dependencies: a later task waits for an earlier one, so none closes a loop.
  const seen = new Set<string>();
  for (let d = 0; d < settings.dependencies && settings.tasks > 1; d += 1) {
    const later = between(2, settings.tasks);
    const earlier = between(Math.max(1, later - 50), later - 1);
    const pair = `${later}:${earlier}`;
    if (seen.has(pair)) continue;
    seen.add(pair);
    dependencies.add([`tsk_load_${run}_${p}_${later}`, `tsk_load_${run}_${p}_${earlier}`]);
  }

  // Wiki: a tree, 20 top-level pages and the rest under earlier pages, each about 2 KB of Markdown.
  const pageIds: string[] = [];
  for (let w = 1; w <= settings.wiki; w += 1) {
    const id = `wiki_load_${run}_${p}_${w}`;
    const title = `${sentence(between(2, 5))} ${w}`;
    const parent = w > 20 ? pick(pageIds) : null;
    const created = now - between(1, 365) * day;
    let body = "";
    for (let r = 1; r <= settings.wikiRevisions; r += 1) {
      body = `# ${title}\n\n${paragraph(1000)}\n\n## Notes\n\n- ${sentence(8)}\n- ${sentence(8)}\n\n${paragraph(800)}\n`;
      wikiRevisions.add([`${id}_rev_${r}`, id, body, pick(people), sqlTimeAt(created + r * day), r, title]);
    }
    wikiPages.add([
      id,
      projectId,
      parent,
      title,
      `load-page-${w}`,
      body,
      localUserId,
      localUserId,
      sqlTimeAt(created),
      sqlTimeAt(created + settings.wikiRevisions * day),
      settings.wikiRevisions,
      w,
    ]);
    pageIds.push(id);
  }
}

// Inbox items for local@example.com: newest first, a fifth unread.
inboxTargets.forEach(([projectId, taskId, commentId], n) => {
  const at = now - n * 3_600_000;
  inbox.add([
    `inbox_load_${run}_${n}`,
    workspaceId,
    localUserId,
    commentId ? pick(["commented", "mentioned"]) : "assigned",
    projectId,
    taskId,
    commentId,
    pick(memberIds.length ? memberIds : [localUserId]),
    commentId ? sentence(10) : null,
    n % 5 === 0 ? null : isoAt(at + 60_000),
    isoAt(at),
  ]);
});

// Parents before children, tasks before what refers to them.
for (const inserts of [
  users,
  workspaceMembers,
  projects,
  statuses,
  projectMembers,
  categories,
  milestones,
  tasks,
  events,
  comments,
  dependencies,
  wikiPages,
  wikiRevisions,
  inbox,
]) {
  inserts.flush();
  out.push(...inserts.statements);
}

mkdirSync(persistTo, { recursive: true });
const file = `${persistTo}/load-${run}.sql`;
writeFileSync(file, `${out.join("\n")}\n`);
const summary = {
  run,
  file,
  rows: { tasks: tasks.rowCount, comments: comments.rowCount, events: events.rowCount, wikiPages: wikiPages.rowCount },
};
console.log(JSON.stringify(summary));
if (process.argv.includes("--sql-only")) process.exit(0);

const result = spawnSync(
  "pnpm",
  [
    "exec",
    "wrangler",
    "d1",
    "execute",
    "projectflare",
    "--local",
    `--persist-to=${persistTo}`,
    `--file=${file}`,
    "--yes",
  ],
  { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, WRANGLER_SEND_METRICS: "false" } },
);
if (result.status !== 0) process.exit(result.status ?? 1);
console.log(`Loaded run ${run} into ${persistTo}.`);
