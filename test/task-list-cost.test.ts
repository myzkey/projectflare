import { beforeEach, describe, expect, it } from "vitest";
import { projectMetricsUseCase, projectReportUseCase } from "../packages/core/src/application/usecases/task-history";
import { maxTasksPerProject } from "../packages/core/src/domain/task-input";
import { taskSortDefaults } from "../packages/core/src/domain/task-query";
import {
  maxStatusChanges,
  projectFlowMetrics,
  type StatusChange,
  taskFlow,
} from "../packages/core/src/domain/task-metrics";
import type { StatusChangeBound, TaskHistoryRepository } from "../packages/core/src/ports/task-history";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createD1TaskHistoryRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-history-repository";
import { createD1TaskRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { postgresRowsRead, rowCountingD1 } from "./support/reads";

describe.each(testDialects)("what a project's task list costs, on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function api(method: string, path: string, body?: unknown, email = "owner@example.com") {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: {
          "CF-Access-Authenticated-User-Email": email,
          ...(body ? { "content-type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  /** `count` tasks of prj_c written straight to the database (numbered from `from`), and the counter left at `counter`. */
  async function fill(count: number, counter: number, from = 1) {
    await db.exec(`
      WITH RECURSIVE n(i) AS (SELECT ${from} UNION ALL SELECT i + 1 FROM n WHERE i < ${from + count - 1})
      INSERT INTO tasks (id, project_id, title, status, number) SELECT 'bulk_' || i, 'prj_c', 'Bulk', 'todo', i FROM n;
      UPDATE projects SET last_task_number = ${counter} WHERE id = 'prj_c';
    `);
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('prj_c', 'ws_demo', 'C', 'c', 'CST');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_c', 'Todo', '#64748b', 1, 0, 0), ('done', 'prj_c', 'Done', '#16a34a', 2, 1, 0);
    `);
  });

  it("lists tasks without their descriptions or links; the task itself has them whole", async () => {
    const description = `${"é".repeat(250)} end`;
    const created = await api("POST", "/api/projects/prj_c/tasks", { title: "Long", description });
    expect(created.status).toBe(201);
    // Links that integrations (webhooks, Backlog) set.
    const links = { externalUrl: "https://example.com/1", backlogIssueUrl: "https://example.backlog.com/view/A-1" };
    await db.exec(
      `UPDATE tasks SET external_url = '${links.externalUrl}', backlog_issue_url = '${links.backlogIssueUrl}' WHERE id = '${created.body.id}'`,
    );
    await api("POST", "/api/projects/prj_c/tasks", { title: "Short" });

    const list = await api("GET", "/api/projects/prj_c/tasks");
    expect(list.status).toBe(200);
    const long = list.body.find((task: any) => task.title === "Long");
    expect(long).toMatchObject({ description: null, taskKey: created.body.taskKey, status: "todo" });
    for (const field of ["descriptionExcerpt", "externalUrl", "backlogIssueUrl"]) {
      expect(long).not.toHaveProperty(field);
    }

    const own = await api("GET", `/api/tasks/${created.body.id}`);
    expect(own.status).toBe(200);
    expect(own.body).toMatchObject({ id: created.body.id, description, taskKey: created.body.taskKey, ...links });
    // Only people who can see the project read it; an unknown task is not found.
    expect((await api("GET", `/api/tasks/${created.body.id}`, undefined, "stranger@example.com")).status).not.toBe(200);
    expect((await api("GET", "/api/tasks/tsk_missing")).status).toBe(404);
  });

  it("lists what a task refers to by id; the task itself, its relatives and the lists across projects name it", async () => {
    await db.exec(`
      INSERT INTO task_categories (id, project_id, name, color) VALUES ('cat_ui', 'prj_c', 'Design', '#ff0000');
      INSERT INTO task_milestones (id, project_id, name, due_on) VALUES ('ms_beta', 'prj_c', 'Beta', '2027-02-01');
      INSERT INTO users (id, email, name) VALUES ('usr_gone', 'gone@example.com', 'Gone Person');
    `);
    const me = (await api("GET", "/api/me")).body;
    const made = await api("POST", "/api/projects/prj_c/tasks", { title: "Mine", assigneeUserId: me.id });
    expect(made.status).toBe(201);
    await db.exec(`UPDATE tasks SET category_id = 'cat_ui', milestone_id = 'ms_beta' WHERE id = '${made.body.id}'`);
    // The answer to a change is the whole task, named.
    const mine = await api("PATCH", `/api/tasks/${made.body.id}`, { progress: 10 });
    expect(mine.status).toBe(200);
    const theirs = await api("POST", "/api/projects/prj_c/tasks", { title: "Theirs", parentTaskId: mine.body.id });
    // Someone who left the organization stays the assignee of the tasks they had.
    await db.exec(`UPDATE tasks SET assignee_user_id = 'usr_gone' WHERE id = '${theirs.body.id}'`);
    await api("POST", "/api/projects/prj_c/tasks", { title: "Nobody's" });

    const list = await api("GET", "/api/projects/prj_c/tasks");
    expect(list.status).toBe(200);
    const byTitle = (title: string) => list.body.find((task: any) => task.title === title);
    expect(byTitle("Mine")).toMatchObject({
      status: "todo",
      categoryId: "cat_ui",
      milestoneId: "ms_beta",
      assigneeUserId: me.id,
    });
    const referenced = ["statusName", "statusColor", "statusPosition", "statusIsDone", "statusIsArchived"];
    const named = ["categoryName", "categoryColor", "milestoneName", "milestoneDueOn"];
    for (const task of list.body) {
      for (const field of [...referenced, ...named]) expect(task).not.toHaveProperty(field);
    }
    // A member's name is in the project's members; one who is not is named here.
    expect(byTitle("Mine")).not.toHaveProperty("assigneeName");
    expect(byTitle("Nobody's")).not.toHaveProperty("assigneeName");
    expect(byTitle("Theirs")).toMatchObject({ assigneeUserId: "usr_gone", assigneeName: "Gone Person" });
    const members = await api("GET", "/api/projects/prj_c/members");
    expect(members.body.map((member: any) => member.userId)).toContain(me.id);
    expect(members.body.map((member: any) => member.userId)).not.toContain("usr_gone");

    const whole = {
      statusName: "Todo",
      statusColor: "#64748b",
      statusPosition: 1,
      statusIsDone: 0,
      categoryName: "Design",
      categoryColor: "#ff0000",
      milestoneName: "Beta",
      milestoneDueOn: "2027-02-01",
      assigneeName: me.name,
    };
    expect(mine.body).toMatchObject(whole);
    expect((await api("GET", `/api/tasks/${mine.body.id}`)).body).toMatchObject(whole);
    const relatives = await api("GET", `/api/tasks/${theirs.body.id}/relatives`);
    expect(relatives.status).toBe(200);
    expect((await api("GET", `/api/tasks/${mine.body.id}/relatives`)).body.children[0]).toMatchObject({
      statusName: "Todo",
      assigneeName: "Gone Person",
    });
    const across = await api("GET", "/api/workspaces/ws_demo/tasks");
    expect(across.body.tasks.find((task: any) => task.id === mine.body.id)).toMatchObject({ statusName: "Todo" });
  });

  it("still checks parents and reports from the list without descriptions", async () => {
    const parent = await api("POST", "/api/projects/prj_c/tasks", { title: "Parent", description: "x".repeat(5000) });
    const child = await api("POST", "/api/projects/prj_c/tasks", { title: "Child", parentTaskId: parent.body.id });
    expect(child.status).toBe(201);
    expect(child.body.parentTaskId).toBe(parent.body.id);
    // A task cannot go under its own subtask.
    const loop = await api("PATCH", `/api/tasks/${parent.body.id}`, { parentTaskId: child.body.id });
    expect(loop.status).toBe(400);
    // Editing a task keeps its description.
    await api("PATCH", `/api/tasks/${parent.body.id}`, { title: "Parent, renamed" });
    expect((await api("GET", `/api/tasks/${parent.body.id}`)).body.description).toBe("x".repeat(5000));

    const from = new Date(Date.now() - 86_400_000).toISOString();
    const to = new Date(Date.now() + 86_400_000).toISOString();
    const report = await api("GET", `/api/projects/prj_c/report?from=${from}&to=${to}`);
    expect(report.status).toBe(200);
    expect(report.body.created.map((task: any) => task.title).sort()).toEqual(["Child", "Parent, renamed"]);
    expect(report.body.truncated).toBe(false);
  });

  it(`refuses a task past ${maxTasksPerProject} in a project, for every way of making one`, async () => {
    await fill(maxTasksPerProject - 1, maxTasksPerProject - 1);
    expect((await api("POST", "/api/projects/prj_c/tasks", { title: "Last one" })).status).toBe(201);

    const refused = await api("POST", "/api/projects/prj_c/tasks", { title: "One too many" });
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ error: "limit_reached", limit: "tasksPerProject", max: maxTasksPerProject });
    const imported = await api("POST", "/api/projects/prj_c/tasks/import", {
      importId: "import_0001",
      rows: [{ line: 2, title: "Imported" }],
      dryRun: true,
    });
    expect(imported.status).toBe(409);
    expect(imported.body).toMatchObject({ error: "limit_reached", limit: "tasksPerProject" });
    const count = await db.get<{ count: number }>("SELECT COUNT(*) AS count FROM tasks WHERE project_id = 'prj_c'");
    expect(Number(count?.count)).toBe(maxTasksPerProject);
    // Other projects are not affected.
    const projects = await api("POST", "/api/workspaces/ws_demo/projects", { name: "Other", slug: "other" });
    expect((await api("POST", `/api/projects/${projects.body.id}/tasks`, { title: "Fine" })).status).toBe(201);
  });

  it("counts the tasks when the counter says nothing (a restored project), and lists at most the limit", async () => {
    // More tasks than the limit (from before it), with a counter that was reset.
    await fill(maxTasksPerProject + 1, 0);
    const refused = await api("POST", "/api/projects/prj_c/tasks", { title: "One too many" });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("limit_reached");

    // Which tasks are listed follows the board's order: a todo task due soon (made last) is in, a done one is not.
    await db.exec(`
      UPDATE tasks SET due_on = '2026-01-01' WHERE id = 'bulk_${maxTasksPerProject + 1}';
      INSERT INTO tasks (id, project_id, title, status, number) VALUES ('tsk_done', 'prj_c', 'Done', 'done', 0);
    `);
    const list = await api("GET", "/api/projects/prj_c/tasks");
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(maxTasksPerProject);
    expect(list.body[0].id).toBe(`bulk_${maxTasksPerProject + 1}`);
    expect(list.body.some((task: any) => task.id === "tsk_done")).toBe(false);
  });

  it("lists the tasks in the board's order, as the database's ORDER BY gives it", async () => {
    await db.exec(`
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('doing', 'prj_c', 'Doing', '#2563eb', 0, 0, 0);
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 60)
      INSERT INTO tasks (id, project_id, title, status, due_on, created_at, number)
      SELECT 'ord_' || ((i * 37) % 61), 'prj_c', 'Ordered',
        CASE i % 4 WHEN 0 THEN 'todo' WHEN 1 THEN 'done' WHEN 2 THEN 'doing' ELSE 'removed' END,
        CASE WHEN i % 3 = 0 THEN NULL WHEN i % 3 = 1 THEN '2027-01-0' || (i % 9 + 1) ELSE '2027-01-0' || (i % 9 + 1) || 'T09:00:00Z' END,
        '2026-12-0' || (i % 5 + 1) || 'T00:00:00Z', i FROM n;
    `);
    const expected = await db.all<{ id: string }>(
      `
      SELECT t.id FROM tasks t LEFT JOIN task_statuses s ON s.project_id = t.project_id AND s.id = t.status
      WHERE t.project_id = 'prj_c'
      ORDER BY COALESCE(s.position, ${taskSortDefaults.statusPosition}), COALESCE(t.due_on, '${taskSortDefaults.dueOn}'),
        t.created_at, t.id COLLATE "C"
    `.replace(' COLLATE "C"', dialect === "postgres" ? ' COLLATE "C"' : ""),
    );
    const list = await api("GET", "/api/projects/prj_c/tasks");
    expect(list.status).toBe(200);
    expect(list.body.map((task: any) => task.id)).toEqual(expected.map((row) => row.id));
    // A project that once had more tasks than the limit (its counter past it) is sorted by the database: alike.
    await db.exec(`UPDATE projects SET last_task_number = ${maxTasksPerProject + 5} WHERE id = 'prj_c'`);
    const past = await api("GET", "/api/projects/prj_c/tasks");
    expect(past.body.map((task: any) => task.id)).toEqual(expected.map((row) => row.id));
  });

  it("reads a project's tasks once, within the limit and past it", async () => {
    /** The tasks listed, and the rows read for them (on D1, which does not count them: the rows handed back). */
    const reads = async () => {
      if (dialect === "postgres") {
        await db.exec("ANALYZE tasks");
        const before = await postgresRowsRead(db);
        const listed = await createD1TaskRepository(env).listByProjectId("prj_c");
        return { listed: listed.length, rows: (await postgresRowsRead(db)) - before };
      }
      const counter = rowCountingD1((env as any).DB);
      const listed = await createD1TaskRepository({ ...env, DB: counter.db }).listByProjectId("prj_c");
      return { listed: listed.length, rows: counter.counts.rows };
    };
    // Within the limit: one read, sorted here.
    await fill(maxTasksPerProject, maxTasksPerProject);
    const within = await reads();
    // Past it (a project from before the limit): one read, sorted by the database; nothing read unsorted first.
    await db.exec(`
      INSERT INTO tasks (id, project_id, title, status, number) VALUES ('tsk_over', 'prj_c', 'Over', 'todo', ${maxTasksPerProject + 1});
      UPDATE projects SET last_task_number = ${maxTasksPerProject + 1} WHERE id = 'prj_c';
    `);
    const past = await reads();
    console.info(
      `listing ${maxTasksPerProject} / ${maxTasksPerProject + 1} tasks on ${dialect}: ${within.rows} / ${past.rows} rows`,
    );
    expect([within.listed, past.listed]).toEqual([maxTasksPerProject, maxTasksPerProject]);
    expect(within.rows).toBeLessThan(maxTasksPerProject * 1.2);
    expect(past.rows).toBeLessThan(maxTasksPerProject * 1.2);
  });

  it("reads the newest or the oldest status changes, at most as many as asked, oldest first", async () => {
    await db.exec(`
      INSERT INTO tasks (id, project_id, title, status) VALUES ('tsk_1', 'prj_c', 'One', 'todo');
      INSERT INTO task_events (id, task_id, project_id, field, old_value_json, new_value_json, actor_type, source,
        operation_id, automation_depth, occurred_at) VALUES
        ('evt_1', 'tsk_1', 'prj_c', 'status', '"todo"', '"done"', 'user', 'ui', 'op_1', 0, '2026-01-01T00:00:00.000Z'),
        ('evt_2', 'tsk_1', 'prj_c', 'status', '"done"', '"todo"', 'user', 'ui', 'op_2', 0, '2026-01-02T00:00:00.000Z'),
        ('evt_3', 'tsk_1', 'prj_c', 'status', '"todo"', '"done"', 'user', 'ui', 'op_3', 0, '2026-01-03T00:00:00.000Z');
    `);
    const history = createD1TaskHistoryRepository(env);
    const since = "2025-12-01T00:00:00.000Z";
    const newest = await history.listStatusChanges("prj_c", { since }, { limit: 2, keep: "newest" });
    expect(newest.map((change) => change.at)).toEqual(["2026-01-02T00:00:00.000Z", "2026-01-03T00:00:00.000Z"]);
    const oldest = await history.listStatusChanges("prj_c", { since }, { limit: 2, keep: "oldest" });
    expect(oldest.map((change) => change.at)).toEqual(["2026-01-01T00:00:00.000Z", "2026-01-02T00:00:00.000Z"]);
    expect(oldest[0]).toMatchObject({ taskId: "tsk_1", from: "todo", to: "done" });
  });
});

describe("flow metrics over many tasks and changes", () => {
  const statuses = [
    { id: "todo", position: 1, isDone: false },
    { id: "doing", position: 2, isDone: false },
    { id: "done", position: 3, isDone: true },
  ];
  const now = "2026-03-01T00:00:00.000Z";
  const at = (minutes: number) => new Date(Date.parse("2026-01-01T00:00:00.000Z") + minutes * 60_000).toISOString();

  function project(taskCount: number, changesPerTask: number) {
    const tasks = Array.from({ length: taskCount }, (_, index) => ({
      id: `tsk_${index}`,
      status: "done",
      createdAt: at(0),
    }));
    const changes: StatusChange[] = [];
    const cycle = ["doing", "done", "todo"];
    for (let step = 0; step < changesPerTask; step++) {
      for (const [index, task] of tasks.entries()) {
        changes.push({
          taskId: task.id,
          from: step ? (cycle[(step - 1) % 3] as string) : "todo",
          to: cycle[step % 3] as string,
          at: at(step * 10 + 1 + (index % 7)),
        });
      }
    }
    return { tasks, changes };
  }

  it("gives each task the same flow as working it out alone", () => {
    const { tasks, changes } = project(30, 8);
    const metrics = projectFlowMetrics(tasks, changes, statuses, now);
    const flows = tasks.map((task) => taskFlow(task, changes, statuses, now));
    expect(metrics.reworkCount).toBe(flows.reduce((sum, flow) => sum + flow.reworkCount, 0));
    expect(metrics.completedCount).toBe(flows.filter((flow) => flow.leadTimeHours !== null).length);
  });

  it("groups the changes by task once, so thousands of tasks and changes stay fast", () => {
    // 5,000 tasks with 10 changes each: 50,000 changes, 250 million comparisons when each task scanned them all.
    const { tasks, changes } = project(5_000, 10);
    const started = performance.now();
    const metrics = projectFlowMetrics(tasks, changes, statuses, now);
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(metrics.reworkCount).toBe(5_000 * 3);
  });

  it(`works on at most ${maxStatusChanges} changes, the newest, and says when it left some out`, async () => {
    const asked: StatusChangeBound[] = [];
    const changes: StatusChange[] = Array.from({ length: maxStatusChanges + 1 }, (_, index) => ({
      taskId: "tsk_1",
      from: index % 2 ? "done" : "todo",
      to: index % 2 ? "todo" : "done",
      at: at(index),
    }));
    const history: TaskHistoryRepository = {
      listTaskEvents: async () => [],
      listStatusChanges: async (_projectId, _range, bound) => {
        asked.push(bound);
        return bound.keep === "newest" ? changes.slice(-bound.limit) : changes.slice(0, bound.limit);
      },
      listMetricsTasks: async () => [{ id: "tsk_1", status: "done", createdAt: at(0) }],
      listStatuses: async () => statuses,
      listReportTasks: async () => [],
    };
    const metrics = await projectMetricsUseCase({ projectId: "prj_c", days: 365, now }, history);
    expect(asked).toEqual([{ limit: maxStatusChanges + 1, keep: "newest" }]);
    expect(metrics.truncated).toBe(true);
    // The oldest change (the first completion) was left out: the newest ones are used.
    expect(metrics.throughput.reduce((sum, day) => sum + day.completed, 0)).toBe(maxStatusChanges / 2);

    asked.length = 0;
    const report = await projectReportUseCase(
      { projectId: "prj_c", from: at(-60), to: at(maxStatusChanges + 60), now },
      {
        history,
        tasks: {
          listStatuses: async () => statuses.map((status) => ({ ...status, isArchived: false })) as never,
        },
      },
    );
    expect(asked).toEqual([
      { limit: maxStatusChanges + 1, keep: "newest" },
      { limit: maxStatusChanges + 1, keep: "oldest" },
    ]);
    expect(report.truncated).toBe(true);
  });
});
