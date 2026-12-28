import { beforeEach, describe, expect, it } from "vitest";
import { projectReportUseCase } from "../packages/core/src/application/usecases/task-history";
import {
  buildProjectReport,
  checkReportDueBefore,
  checkReportPeriod,
  type ProjectReport,
  reportTaskQuery,
} from "../packages/core/src/domain/project-report";
import { maxStatusChanges } from "../packages/core/src/domain/task-metrics";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createD1TaskHistoryRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-history-repository";
import { createD1TaskRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/**
 * The report as it was worked out before it read only the tasks it can name: from the project's whole list of tasks
 * (listByProjectId, every column but the description). The oracle the narrow read is checked against.
 */
async function reportFromWholeList(env: Env, projectId: string, from: string, to: string, now: string) {
  const period = checkReportPeriod(from, to);
  const tasks = createD1TaskRepository(env);
  const history = createD1TaskHistoryRepository(env);
  const bound = (keep: "newest" | "oldest") => ({ limit: maxStatusChanges + 1, keep });
  const [all, inPeriod, later, statuses] = await Promise.all([
    tasks.listByProjectId(projectId),
    history.listStatusChanges(projectId, { since: period.from, until: period.to }, bound("newest")),
    history.listStatusChanges(projectId, { since: period.to }, bound("oldest")),
    tasks.listStatuses(projectId),
  ]);
  return buildProjectReport({ ...period, now, tasks: all, changes: inPeriod, laterChanges: later, statuses });
}

/** The oracle's report with only the open tasks due before a day, as the page keeps them. */
const dueBefore = (report: ProjectReport, day: string): ProjectReport => ({
  ...report,
  openWithDueDate: report.openWithDueDate.filter((task) => (task.dueOn as string).slice(0, 10) < day),
});

/** A D1 binding that counts the rows (and their JSON bytes) the database hands back, and the statements. */
function countingD1(inner: D1Database) {
  const counts = { rows: 0, bytes: 0, statements: 0 };
  const take = (rows: unknown[]) => {
    counts.rows += rows.length;
    counts.bytes += rows.reduce<number>((sum, row) => sum + JSON.stringify(row).length, 0);
  };
  const wrap = (stmt: any): any => ({
    inner: stmt,
    bind: (...values: unknown[]) => wrap(stmt.bind(...values)),
    first: async (...args: unknown[]) => {
      counts.statements++;
      const row = await stmt.first(...args);
      if (row !== null) take([row]);
      return row;
    },
    all: async () => {
      counts.statements++;
      const result = await stmt.all();
      take(result.results);
      return result;
    },
    run: () => {
      counts.statements++;
      return stmt.run();
    },
    raw: async () => {
      counts.statements++;
      const rows = await stmt.raw();
      take(rows);
      return rows;
    },
  });
  const db = {
    prepare: (sql: string) => wrap(inner.prepare(sql)),
    batch: (statements: any[]) => inner.batch(statements.map((stmt) => stmt.inner)),
    exec: (sql: string) => inner.exec(sql),
  };
  return { counts, db: db as unknown as D1Database };
}

/** Deterministic numbers in [0, 1). */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

const quote = (value: string | null) => (value === null ? "NULL" : `'${value.replaceAll("'", "''")}'`);
const iso = (time: number) => new Date(time).toISOString();
/** A stored time in one of the forms rows have: CURRENT_TIMESTAMP's (no zone), ISO in UTC, or with an offset. */
function stored(time: number, form: number) {
  const utc = new Date(time).toISOString();
  if (form === 0) return `${utc.slice(0, 10)} ${utc.slice(11, 19)}`;
  if (form === 1) return utc;
  const local = new Date(time + 9 * 3_600_000).toISOString();
  return `${local.slice(0, 19)}+09:00`;
}

const now = "2027-02-15T00:00:00.000Z";
const periods = [
  // A week in Japan (UTC+9), Monday to Monday.
  { from: "2026-12-20T15:00:00.000Z", to: "2026-12-27T15:00:00.000Z", due: "2027-01-04" },
  // A UTC day.
  { from: "2026-12-01T00:00:00.000Z", to: "2026-12-02T00:00:00.000Z", due: "2026-12-03" },
  // November in Los Angeles: it starts in summer time (UTC-7) and ends in winter time (UTC-8).
  { from: "2026-11-01T07:00:00.000Z", to: "2026-12-01T08:00:00.000Z", due: "2027-01-01" },
  // Most of a year, and a period after everything.
  { from: "2026-01-01T00:00:00.000Z", to: "2026-12-31T00:00:00.000Z", due: "2027-01-01" },
  { from: "2027-03-01T00:00:00.000Z", to: "2027-03-08T00:00:00.000Z", due: "2027-03-15" },
];

describe.each(testDialects)("what the report and the dependencies read, on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function api(path: string) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, { headers: { "CF-Access-Authenticated-User-Email": "owner@example.com" } }),
      env,
    );
    const text = await response.text();
    return { status: response.status, size: text.length, body: JSON.parse(text) as any };
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('prj_r', 'ws_demo', 'R', 'r', 'RPT'),
        ('prj_x', 'ws_demo', 'X', 'x', 'OTH');
      INSERT INTO users (id, email, name) VALUES ('usr_1', 'one@example.com', 'One'), ('usr_2', 'two@example.com', 'Two');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_r', 'Todo', '#64748b', 1, 0, 0), ('doing', 'prj_r', 'Doing', '#64748b', 2, 0, 0),
        ('done', 'prj_r', 'Done', '#64748b', 3, 1, 0), ('gone', 'prj_r', 'Shelved', '#64748b', 4, 0, 1),
        ('todo', 'prj_x', 'Todo', '#64748b', 1, 0, 0), ('done', 'prj_x', 'Done', '#64748b', 2, 1, 0);
    `);
  });

  /** A varied project: times in every stored form, statuses defined or not, histories that agree or not. */
  async function seedVaried() {
    const next = random(dialect === "d1" ? 7 : 11);
    const statuses = ["todo", "doing", "done", "gone", "ghost"];
    const pick = <T>(items: T[]) => items[Math.floor(next() * items.length)] as T;
    const start = Date.parse("2025-12-15T00:00:00Z");
    const span = Date.parse("2027-02-10T00:00:00Z") - start;
    const tasks: string[] = [];
    const events: string[] = [];
    let event = 0;
    const addEvent = (project: string, task: string, from: string, to: string, at: number) => {
      event++;
      events.push(
        `('evt_${event}', '${task}', '${project}', 'status', '"${from}"', '"${to}"', 'op_${event}', '${iso(at)}')`,
      );
    };
    for (let index = 0; index < 400; index++) {
      const id = `tsk_${String(index).padStart(3, "0")}`;
      const created = start + Math.floor(next() * span);
      const changes = Math.floor(next() * 5);
      let status = pick(statuses.slice(0, 2));
      let at = created;
      for (let step = 0; step < changes; step++) {
        at += Math.floor(next() * 40 * 86_400_000);
        const to = pick(statuses);
        addEvent("prj_r", id, status, to, at);
        status = to;
      }
      // Now and then the task's status is not where its history left it.
      if (next() < 0.1) status = pick(statuses);
      const dueDay = iso(created + Math.floor((next() - 0.3) * 90 * 86_400_000)).slice(0, 10);
      const due = next() < 0.3 ? null : next() < 0.2 ? `${dueDay}T09:00:00Z` : dueDay;
      const number = next() < 0.1 ? "NULL" : String(index + 1);
      const assignee = next() < 0.4 ? "NULL" : quote(pick(["usr_1", "usr_2"]));
      const title = `Task ${index}${next() < 0.1 ? " it's" : ""}`;
      tasks.push(
        `('${id}', 'prj_r', ${quote(title)}, '${status}', ${quote(due)}, ${assignee}, ${number}, ${quote(stored(created, index % 3))})`,
      );
    }
    // On the bounds of the Japanese week, in every stored form.
    const edges: Array<[string, string, string | null]> = [
      ["edge_at_start_plain", "2026-12-20 15:00:00", "2027-01-03"],
      ["edge_before_start_plain", "2026-12-20 14:59:59", "2027-01-03T09:00:00Z"],
      ["edge_at_start_offset", "2026-12-21T00:00:00+09:00", "2027-01-04"],
      ["edge_before_start_offset", "2026-12-20T23:59:59+09:00", "2026-12-27"],
      ["edge_at_end_plain", "2026-12-27 15:00:00", "2026-12-27"],
      ["edge_before_end_iso", "2026-12-27T14:59:59.999Z", "2026-12-26"],
      ["edge_after_end_offset", "2026-12-28T00:30:00+09:00", "2026-12-28"],
    ];
    for (const [id, created, due] of edges) {
      tasks.push(`('${id}', 'prj_r', 'Edge', 'todo', ${quote(due)}, NULL, NULL, '${created}')`);
    }
    // Completed on the last millisecond of the week, then reopened after it.
    addEvent("prj_r", "edge_before_end_iso", "todo", "done", Date.parse("2026-12-27T14:59:59.999Z"));
    addEvent("prj_r", "edge_before_end_iso", "done", "todo", Date.parse("2026-12-27T15:00:00.000Z"));
    // Another project's tasks and changes are never in this one's report.
    tasks.push("('other_1', 'prj_x', 'Other', 'todo', '2026-12-24', NULL, 1, '2026-12-22T00:00:00Z')");
    addEvent("prj_x", "other_1", "todo", "done", Date.parse("2026-12-23T00:00:00Z"));
    await db.exec(`
      INSERT INTO tasks (id, project_id, title, status, due_on, assignee_user_id, number, created_at) VALUES
        ${tasks.join(",\n")};
      INSERT INTO task_events (id, task_id, project_id, field, old_value_json, new_value_json, operation_id, occurred_at)
      VALUES ${events.join(",\n")};
    `);
  }

  it("gives the same report as working it out from the whole list, for every period and its bounds", async () => {
    await seedVaried();
    const history = createD1TaskHistoryRepository(env);
    const ports = { history, tasks: createD1TaskRepository(env) };
    for (const period of periods) {
      const expected = await reportFromWholeList(env, "prj_r", period.from, period.to, now);
      const report = await projectReportUseCase({ projectId: "prj_r", ...period, now }, ports);
      expect(report, `${period.from}–${period.to}`).toEqual(expected);
      const limited = await projectReportUseCase({ projectId: "prj_r", ...period, dueBefore: period.due, now }, ports);
      expect(limited, `${period.from}–${period.to} due before ${period.due}`).toEqual(dueBefore(expected, period.due));
    }
    // The data has something in each part of the week's report.
    const week = await reportFromWholeList(env, "prj_r", periods[0]!.from, periods[0]!.to, now);
    expect(week.created.length).toBeGreaterThan(3);
    expect(week.openWithDueDate.length).toBeGreaterThan(10);
    expect(week.created.map((task) => task.id)).toEqual(
      expect.arrayContaining(["edge_at_start_plain", "edge_at_start_offset", "edge_before_end_iso"]),
    );
    for (const id of ["edge_before_start_plain", "edge_before_start_offset", "edge_at_end_plain"]) {
      expect(week.created.map((task) => task.id)).not.toContain(id);
    }
  });

  it("answers over HTTP as before, and only lists the open tasks due before ?dueBefore=", async () => {
    await seedVaried();
    const { from, to } = periods[0]!;
    const expected = await reportFromWholeList(env, "prj_r", from, to, new Date().toISOString());
    const whole = await api(`/api/projects/prj_r/report?from=${from}&to=${to}`);
    expect(whole.status).toBe(200);
    // `now` only bounds the flow's times, and the week is long past.
    expect(whole.body).toEqual(JSON.parse(JSON.stringify(expected)));

    const limited = await api(`/api/projects/prj_r/report?from=${from}&to=${to}&dueBefore=2027-01-03`);
    expect(limited.body.openWithDueDate.map((task: any) => task.id)).toEqual(
      dueBefore(expected, "2027-01-03").openWithDueDate.map((task) => task.id),
    );
    // A due date with a time is in by its day: due on the 3rd is not before the 3rd.
    const ids = limited.body.openWithDueDate.map((task: any) => task.id);
    expect(ids).not.toContain("edge_at_start_plain");
    expect(ids).not.toContain("edge_before_start_plain");
    expect(limited.size).toBeLessThan(whole.size);
    for (const bad of ["2027-02-30", "soon", "2027-1-3"]) {
      const refused = await api(`/api/projects/prj_r/report?from=${from}&to=${to}&dueBefore=${bad}`);
      expect(refused, bad).toMatchObject({ status: 400, body: { error: "invalid_date", field: "dueBefore" } });
    }
  });

  it("lists the dependencies without titles for ?fields=edges, in the same order", async () => {
    await db.exec(`
      INSERT INTO tasks (id, project_id, title, status, created_at) VALUES
        ('a', 'prj_r', 'Alpha', 'todo', '2026-12-01T00:00:00Z'), ('b', 'prj_r', 'Beta', 'todo', '2026-12-01T00:00:00Z'),
        ('c', 'prj_r', 'Gamma', 'todo', '2026-12-01T00:00:00Z'), ('o', 'prj_x', 'Other', 'todo', '2026-12-01T00:00:00Z'),
        ('p', 'prj_x', 'Other 2', 'todo', '2026-12-01T00:00:00Z');
      INSERT INTO task_dependencies (task_id, depends_on_task_id, created_at) VALUES
        ('b', 'a', '2026-12-02T00:00:00Z'), ('c', 'a', '2026-12-03T00:00:00Z'), ('c', 'b', '2026-12-03T00:00:00Z'),
        ('p', 'o', '2026-12-04T00:00:00Z');
    `);
    const whole = await api("/api/projects/prj_r/dependencies");
    expect(whole.body).toEqual([
      { taskId: "c", dependsOnTaskId: "a", taskTitle: "Gamma", dependsOnTitle: "Alpha", createdAt: expect.any(String) },
      { taskId: "c", dependsOnTaskId: "b", taskTitle: "Gamma", dependsOnTitle: "Beta", createdAt: expect.any(String) },
      { taskId: "b", dependsOnTaskId: "a", taskTitle: "Beta", dependsOnTitle: "Alpha", createdAt: expect.any(String) },
    ]);
    const edges = await api("/api/projects/prj_r/dependencies?fields=edges");
    expect(edges.status).toBe(200);
    expect(edges.body).toEqual(
      whole.body.map((item: any) => ({ taskId: item.taskId, dependsOnTaskId: item.dependsOnTaskId })),
    );
  });

  it("reads only the tasks the report can name, not the project's whole list", async () => {
    // 3,000 tasks made long ago and long finished (with due dates), 30 open ones due far ahead, 20 made in the week.
    await db.exec(`
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 3000)
      INSERT INTO tasks (id, project_id, title, status, due_on, number, created_at)
      SELECT 'old_' || i, 'prj_r', 'Finished long ago', 'done', '2025-06-01', i, '2025-01-01T00:00:00Z' FROM n;
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 3000)
      INSERT INTO task_events (id, task_id, project_id, field, old_value_json, new_value_json, operation_id, occurred_at)
      SELECT 'evt_old_' || i, 'old_' || i, 'prj_r', 'status', '"todo"', '"done"', 'op_old_' || i, '2025-05-01T00:00:00Z'
      FROM n;
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 30)
      INSERT INTO tasks (id, project_id, title, status, due_on, number, created_at)
      SELECT 'ahead_' || i, 'prj_r', 'Due later', 'todo', '2027-09-01', 4000 + i, '2025-01-01T00:00:00Z' FROM n;
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 20)
      INSERT INTO tasks (id, project_id, title, status, due_on, number, created_at)
      SELECT 'new_' || i, 'prj_r', 'New this week', 'todo', '2026-12-30', 5000 + i, '2026-12-22T00:00:00Z' FROM n;
    `);
    const { from, to, due } = periods[0]!;
    const history = createD1TaskHistoryRepository(env);
    const statuses = await createD1TaskRepository(env).listStatuses("prj_r");
    const read = await history.listReportTasks("prj_r", reportTaskQuery({ from, to, statuses }));
    // The new ones and the open ones with due dates: none of the 3,000 finished ones.
    expect(read).toHaveLength(50);
    const limited = await history.listReportTasks(
      "prj_r",
      reportTaskQuery({ from, to, statuses, dueBefore: checkReportDueBefore(due) }),
    );
    expect(limited).toHaveLength(20);

    const ports = { history, tasks: createD1TaskRepository(env) };
    expect(await projectReportUseCase({ projectId: "prj_r", from, to, now }, ports)).toEqual(
      await reportFromWholeList(env, "prj_r", from, to, now),
    );
  });
});

describe("what the report and the dependencies cost at 10,000 tasks, on d1", () => {
  it("reads and sends a fraction of what the whole list did", async () => {
    const db = await createTestDatabase("d1");
    const counting = countingD1(db.env.DB as D1Database);
    const env: Env = { ...db.env, DB: counting.db };
    const api = async (path: string) => {
      const response = await worker.fetch(
        new Request(`http://pf.test${path}`, {
          headers: { "CF-Access-Authenticated-User-Email": "owner@example.com" },
        }),
        env,
      );
      return { status: response.status, text: await response.text() };
    };
    expect((await api("/api/me")).status).toBe(200);
    // 10,000 tasks as the capacity review's: most finished long ago (with due dates), some open, a week's new ones;
    // 5,000 dependencies.
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('prj_big', 'ws_demo', 'Big', 'big', 'BIG');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_big', 'Todo', '#64748b', 1, 0, 0), ('done', 'prj_big', 'Done', '#64748b', 2, 1, 0);
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10000)
      INSERT INTO tasks (id, project_id, title, status, due_on, number, created_at)
      SELECT 'tsk_big_' || i, 'prj_big', 'A task with a title of ordinary length ' || i,
        CASE WHEN i % 10 < 8 THEN 'done' ELSE 'todo' END,
        CASE WHEN i % 10 < 8 THEN '2026-06-01' WHEN i % 10 = 8 THEN '2027-06-01' ELSE NULL END,
        i, CASE WHEN i > 9950 THEN '2026-12-22T00:00:00Z' ELSE '2026-01-01T00:00:00Z' END FROM n;
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 8000)
      INSERT INTO task_events (id, task_id, project_id, field, old_value_json, new_value_json, operation_id, occurred_at)
      SELECT 'evt_big_' || i, 'tsk_big_' || ((i - 1) / 8 * 10 + (i - 1) % 8 + 1), 'prj_big', 'status', '"todo"',
        '"done"', 'op_big_' || i, '2026-05-01T00:00:00Z' FROM n;
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5000)
      INSERT INTO task_dependencies (task_id, depends_on_task_id, created_at)
      SELECT 'tsk_big_' || (i * 2), 'tsk_big_' || (i * 2 - 1), '2026-02-01T00:00:00Z' FROM n;
    `);
    const { from, to, due } = periods[0]!;
    const measure = async <T>(work: () => Promise<T>) => {
      Object.assign(counting.counts, { rows: 0, bytes: 0, statements: 0 });
      const result = await work();
      return { result, ...counting.counts };
    };

    const before = await measure(() => reportFromWholeList(env, "prj_big", from, to, now));
    const whole = await measure(() => api(`/api/projects/prj_big/report?from=${from}&to=${to}`));
    const page = await measure(() => api(`/api/projects/prj_big/report?from=${from}&to=${to}&dueBefore=${due}`));
    const ports = { history: createD1TaskHistoryRepository(env), tasks: createD1TaskRepository(env) };
    const after = await measure(() => projectReportUseCase({ projectId: "prj_big", from, to, now }, ports));
    expect(after.result).toEqual(before.result);

    const dependencies = await api("/api/projects/prj_big/dependencies");
    const edges = await api("/api/projects/prj_big/dependencies?fields=edges");
    expect(JSON.parse(edges.text)).toHaveLength(5000);

    console.info(
      [
        `report, rows handed back: whole list ${before.rows} (${before.bytes} B) -> narrow ${after.rows} (${after.bytes} B)`,
        `report request: ${whole.rows} rows, ${whole.result.text.length} B response; with dueBefore: ${page.rows} rows, ${page.result.text.length} B`,
        `dependencies response: ${dependencies.text.length} B -> edges ${edges.text.length} B`,
      ].join("\n"),
    );
    // The 10,000 tasks are not read: the 50 new ones and the 1,000 open ones with due dates are.
    expect(before.rows).toBeGreaterThan(10_000);
    expect(after.rows).toBeLessThan(1_100);
    expect(page.rows).toBeLessThan(200);
    expect(page.result.text.length * 10).toBeLessThan(whole.result.text.length);
    expect(edges.text.length * 2).toBeLessThan(dependencies.text.length);
  }, 60_000);
});
