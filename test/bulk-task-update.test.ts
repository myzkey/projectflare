import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/**
 * A D1 binding that counts what reaches the database: `calls` is one per round trip (a statement run on its own, or
 * one batch), `statements` every statement, those in a batch included.
 */
function countingD1(inner: D1Database) {
  const counts = { calls: 0, statements: 0 };
  const counted =
    <A extends unknown[], R>(run: (...args: A) => R) =>
    (...args: A) => {
      counts.calls++;
      counts.statements++;
      return run(...args);
    };
  const wrap = (stmt: any): any => ({
    inner: stmt,
    bind: (...values: unknown[]) => wrap(stmt.bind(...values)),
    first: counted((...args: unknown[]) => stmt.first(...args)),
    all: counted(() => stmt.all()),
    run: counted(() => stmt.run()),
    raw: counted(() => stmt.raw()),
  });
  const db = {
    prepare: (sql: string) => wrap(inner.prepare(sql)),
    batch: (statements: any[]) => {
      counts.calls++;
      counts.statements += statements.length;
      return inner.batch(statements.map((stmt) => stmt.inner));
    },
    exec: (sql: string) => inner.exec(sql),
  };
  return { counts, db: db as unknown as D1Database };
}

describe.each(testDialects)("bulk task update on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };

  async function request(method: string, path: string, body?: unknown, email = "owner@example.com") {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { "CF-Access-Authenticated-User-Email": email, "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }
  const patch = (projectId: string, body: unknown, email?: string) =>
    request("PATCH", `/api/projects/${projectId}/tasks`, body, email);
  const statuses = async () =>
    Object.fromEntries(
      (await db.all("SELECT id, status FROM tasks ORDER BY id")).map((row: any) => [row.id, row.status]),
    );
  const userId = async (email: string) =>
    (await db.get<{ id: string }>("SELECT id FROM users WHERE email = ?", email))!.id;
  /** Signs the person in and makes them a member of the organization with this role in prj_a; their id. */
  async function member(email: string, projectRole: "editor" | "viewer") {
    await request("GET", "/api/me", undefined, email);
    const id = await userId(email);
    await db.exec(`
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', '${id}', 'member') ON CONFLICT DO NOTHING;
      INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_a', '${id}', '${projectRole}');
    `);
    return id;
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    // Signing in makes the owner a member of the bootstrap organization.
    await worker.fetch(new Request("http://pf.test/api/me", { headers: owner }), env);
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a'), ('prj_b', 'ws_demo', 'B', 'b');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0),
      ('doing', 'prj_a', 'Doing', '#64748b', 2, 0, 0),
      ('done', 'prj_a', 'Done', '#16a34a', 3, 1, 0);
    INSERT INTO tasks (id, project_id, title, status) VALUES
      ('tsk_1', 'prj_a', 'One', 'todo'),
      ('tsk_2', 'prj_a', 'Two', 'todo'),
      ('tsk_3', 'prj_b', 'Three', 'todo');
  `);
  });

  it("changes every task given, with one operation id in their history", async () => {
    const result = await patch("prj_a", { taskIds: ["tsk_1", "tsk_2"], patch: { status: "doing" } });
    expect(result.status).toBe(200);
    expect(result.body.map((task: any) => task.id)).toEqual(["tsk_1", "tsk_2"]);
    expect(await statuses()).toMatchObject({ tsk_1: "doing", tsk_2: "doing", tsk_3: "todo" });
    const events = await db.all("SELECT task_id, operation_id FROM task_events WHERE field = 'status'");
    expect(events.map((event: any) => event.task_id).sort()).toEqual(["tsk_1", "tsk_2"]);
    expect(new Set(events.map((event: any) => event.operation_id)).size).toBe(1);
  });

  it("changes several fields at once, answering with the tasks in the order given", async () => {
    await db.exec("UPDATE tasks SET priority = 'high' WHERE id = 'tsk_1'");
    const result = await patch("prj_a", {
      taskIds: ["tsk_2", "tsk_1"],
      patch: { priority: "high", dueOn: "2027-02-01", tags: ["a", "b"], title: "Renamed" },
    });
    expect(result.status).toBe(200);
    expect(result.body.map((task: any) => [task.id, task.title, task.priority, task.dueOn, task.tags])).toEqual([
      ["tsk_2", "Renamed", "high", "2027-02-01", ["a", "b"]],
      ["tsk_1", "Renamed", "high", "2027-02-01", ["a", "b"]],
    ]);
    // One event per field that really changed: tsk_1 was already high.
    const events = await db.all<{ task_id: string; field: string }>(
      "SELECT task_id, field FROM task_events ORDER BY task_id, field",
    );
    expect(events.map((event) => `${event.task_id}:${event.field}`)).toEqual([
      "tsk_1:due_on",
      "tsk_1:tags",
      "tsk_1:title",
      "tsk_2:due_on",
      "tsk_2:priority",
      "tsk_2:tags",
      "tsk_2:title",
    ]);
    // Every task's version moved on once; one follow-up record per changed task.
    const versions = await db.all<{ version: number }>("SELECT version FROM tasks WHERE project_id = 'prj_a'");
    expect(versions.map((row) => Number(row.version))).toEqual([2, 2]);
    expect(await db.all("SELECT id FROM outbox_messages")).toHaveLength(2);
  });

  it("writes nothing for a task the change leaves as it is", async () => {
    await db.exec("UPDATE tasks SET status = 'doing' WHERE id = 'tsk_1'");
    const result = await patch("prj_a", { taskIds: ["tsk_1", "tsk_2"], patch: { status: "doing" } });
    expect(result.status).toBe(200);
    expect((await db.all("SELECT task_id FROM task_events")).map((row: any) => row.task_id)).toEqual(["tsk_2"]);
    expect(Number((await db.get<{ version: number }>("SELECT version FROM tasks WHERE id = 'tsk_1'"))!.version)).toBe(
      1,
    );
  });

  it("assigns a member of the project, and refuses someone who is not one", async () => {
    const editor = await member("member@example.com", "editor");
    await request("GET", "/api/me", undefined, "stranger@example.com");
    const stranger = await userId("stranger@example.com");

    const assigned = await patch("prj_a", { taskIds: ["tsk_1", "tsk_2"], patch: { assigneeUserId: editor } });
    expect(assigned.status).toBe(200);
    expect(assigned.body.map((task: any) => task.assigneeUserId)).toEqual([editor, editor]);
    const events = await db.all<{ field: string; new_value_json: string }>(
      "SELECT field, new_value_json FROM task_events ORDER BY task_id",
    );
    expect(events.map((event) => [event.field, JSON.parse(event.new_value_json)])).toEqual([
      ["assignee_user_id", editor],
      ["assignee_user_id", editor],
    ]);

    const refused = await patch("prj_a", { taskIds: ["tsk_1"], patch: { assigneeUserId: stranger } });
    expect(refused).toMatchObject({ status: 400, body: { error: "assignee_not_member" } });
    const unassigned = await patch("prj_a", { taskIds: ["tsk_1", "tsk_2"], patch: { assigneeUserId: null } });
    expect(unassigned.body.map((task: any) => task.assigneeUserId)).toEqual([null, null]);
  });

  it("completes the tasks moved into a done status and reopens those moved out of it", async () => {
    await db.exec("UPDATE tasks SET progress = 40 WHERE id = 'tsk_2'");
    const done = await patch("prj_a", { taskIds: ["tsk_1", "tsk_2"], patch: { status: "done" } });
    expect(done.status).toBe(200);
    for (const task of done.body) {
      expect(task).toMatchObject({ status: "done", progress: 100 });
      expect(task.completedAt).toBeTruthy();
    }
    const fields = await db.all<{ task_id: string; field: string }>(
      "SELECT task_id, field FROM task_events ORDER BY task_id, field",
    );
    expect(fields.map((row) => `${row.task_id}:${row.field}`)).toEqual([
      "tsk_1:progress",
      "tsk_1:status",
      "tsk_2:progress",
      "tsk_2:status",
    ]);

    const reopened = await patch("prj_a", { taskIds: ["tsk_1", "tsk_2"], patch: { status: "todo" } });
    for (const task of reopened.body) expect(task).toMatchObject({ status: "todo", progress: 0, completedAt: null });

    // A status the project does not have changes nothing.
    const unknown = await patch("prj_a", { taskIds: ["tsk_1", "tsk_2"], patch: { status: "nope" } });
    expect(unknown).toMatchObject({ status: 400, body: { error: "task_status_not_found" } });
  });

  it("changes nothing when a task belongs to another project, or does not exist", async () => {
    const result = await patch("prj_a", { taskIds: ["tsk_1", "tsk_3"], patch: { status: "doing" } });
    expect(result.status).toBe(404);
    expect(result.body.error).toBe("task_not_found");
    expect((await patch("prj_a", { taskIds: ["tsk_1", "tsk_missing"], patch: { status: "doing" } })).status).toBe(404);
    expect(await statuses()).toMatchObject({ tsk_1: "todo", tsk_3: "todo" });
    expect(await db.all("SELECT id FROM task_events")).toEqual([]);
  });

  it("refuses someone who may only read the project, changing nothing", async () => {
    await member("viewer@example.com", "viewer");
    const result = await patch(
      "prj_a",
      { taskIds: ["tsk_1", "tsk_2"], patch: { status: "doing" } },
      "viewer@example.com",
    );
    expect(result.status).toBe(403);
    expect(await statuses()).toMatchObject({ tsk_1: "todo", tsk_2: "todo" });
  });

  it("changes no task when one of them fails its checks", async () => {
    // tsk_2 starts after the due date the change gives: refused, and tsk_1 is not changed either.
    await db.exec("UPDATE tasks SET starts_on = '2027-03-01' WHERE id = 'tsk_2'");
    const result = await patch("prj_a", { taskIds: ["tsk_1", "tsk_2"], patch: { dueOn: "2027-02-01" } });
    expect(result.status).toBe(400);
    expect(await db.all("SELECT due_on FROM tasks WHERE project_id = 'prj_a' AND due_on IS NOT NULL")).toEqual([]);
    expect(await db.all("SELECT id FROM task_events")).toEqual([]);
  });

  it("moves tasks under a parent, checking each against the tree as the ones before it leave it", async () => {
    await db.exec("INSERT INTO tasks (id, project_id, title, status) VALUES ('tsk_p', 'prj_a', 'Parent', 'todo')");
    const tree = async () =>
      Number((await db.get<{ v: number }>("SELECT task_tree_version AS v FROM projects WHERE id = 'prj_a'"))!.v);
    const before = await tree();
    const moved = await patch("prj_a", { taskIds: ["tsk_1", "tsk_2"], patch: { parentTaskId: "tsk_p" } });
    expect(moved.status).toBe(200);
    expect(moved.body.map((task: any) => task.parentTaskId)).toEqual(["tsk_p", "tsk_p"]);
    expect(await tree()).toBeGreaterThan(before);
    // The parent under its own child: refused, and nothing changes.
    const cycle = await patch("prj_a", { taskIds: ["tsk_p"], patch: { parentTaskId: "tsk_1" } });
    expect(cycle.status).toBe(400);
    expect(
      (await db.get<{ parent_task_id: string | null }>("SELECT parent_task_id FROM tasks WHERE id = 'tsk_p'"))!
        .parent_task_id,
    ).toBeNull();
  });

  it("makes a category named in the change once, only when every task passes", async () => {
    const result = await patch("prj_a", { taskIds: ["tsk_1", "tsk_2"], patch: { categoryName: "Infra" } });
    expect(result.status).toBe(200);
    const categories = await db.all<{ id: string }>("SELECT id FROM task_categories WHERE project_id = 'prj_a'");
    expect(categories).toHaveLength(1);
    expect(result.body.map((task: any) => task.categoryId)).toEqual([categories[0].id, categories[0].id]);

    await db.exec("UPDATE tasks SET starts_on = '2027-03-01' WHERE id = 'tsk_2'");
    const refused = await patch("prj_a", {
      taskIds: ["tsk_1", "tsk_2"],
      patch: { categoryName: "Other", dueOn: "2027-02-01" },
    });
    expect(refused.status).toBe(400);
    expect(await db.all("SELECT id FROM task_categories WHERE project_id = 'prj_a'")).toHaveLength(1);
  });

  it("retries on the latest tasks when one was changed in between, and gives up with the conflict", async () => {
    const real = env;
    // Every time the tasks are read, someone else changes tsk_2 first: its version keeps moving.
    let reads = 0;
    let bump = Infinity;
    const withRace = (inner: Env): Env => {
      const sql = (inner as any).SQL;
      if (sql) {
        return {
          ...inner,
          SQL: {
            ...sql,
            batch: async (queries: any[]) => {
              if (reads++ < bump)
                await db.exec("UPDATE tasks SET version = version + 1, title = 'Theirs' WHERE id = 'tsk_2'");
              return sql.batch(queries);
            },
          },
        };
      }
      const d1 = (inner as any).DB as D1Database;
      return {
        ...inner,
        DB: {
          prepare: (query: string) => d1.prepare(query),
          exec: (query: string) => d1.exec(query),
          batch: async (statements: any[]) => {
            if (reads++ < bump)
              await db.exec("UPDATE tasks SET version = version + 1, title = 'Theirs' WHERE id = 'tsk_2'");
            return d1.batch(statements);
          },
        } as unknown as D1Database,
      };
    };

    // Moved once: the change is made again on the latest tasks, keeping the other write's title.
    bump = 1;
    env = withRace(real);
    const retried = await patch("prj_a", { taskIds: ["tsk_1", "tsk_2"], patch: { status: "doing" } });
    expect(retried.status).toBe(200);
    expect(retried.body.map((task: any) => [task.id, task.status, task.title])).toEqual([
      ["tsk_1", "doing", "One"],
      ["tsk_2", "doing", "Theirs"],
    ]);
    expect(await db.all("SELECT id FROM task_events WHERE field = 'status'")).toHaveLength(2);

    // Moving every time: 409 task_version_conflict with the task as it is now, and no task changed.
    reads = 0;
    bump = Infinity;
    env = withRace(real);
    const conflict = await patch("prj_a", { taskIds: ["tsk_1", "tsk_2"], patch: { status: "todo" } });
    expect(conflict.status).toBe(409);
    expect(conflict.body).toMatchObject({ error: "task_version_conflict", task: { id: "tsk_2" } });
    env = real;
    expect(await statuses()).toMatchObject({ tsk_1: "doing", tsk_2: "doing" });
  });

  it("refuses a request without tasks or a change, and one with too many tasks", async () => {
    expect((await patch("prj_a", { taskIds: [], patch: { status: "doing" } })).body.error).toBe("task_ids_required");
    expect((await patch("prj_a", { taskIds: ["tsk_1"] })).body.error).toBe("task_patch_required");
    const many = Array.from({ length: 101 }, (_, index) => `tsk_${index}`);
    expect(await patch("prj_a", { taskIds: many, patch: { status: "doing" } })).toMatchObject({
      status: 400,
      body: { error: "too_many_tasks", limit: 100 },
    });
  });

  it.runIf(dialect === "d1")("changes 100 tasks in a constant number of database calls", async () => {
    const editor = await member("member@example.com", "editor");
    await db.exec(`
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 100)
      INSERT INTO tasks (id, project_id, title, status, number) SELECT 'bulk_' || i, 'prj_a', 'Bulk', 'todo', i FROM n;
    `);
    const taskIds = Array.from({ length: 100 }, (_, index) => `bulk_${index + 1}`);
    const counter = countingD1((env as any).DB);
    // With a queue, as deployed: the follow-up work is sent on, not done in the request.
    const sent: unknown[] = [];
    const queue = {
      send: async (body: unknown) => void sent.push(body),
      sendBatch: async (messages: { body: unknown }[]) => void sent.push(...messages.map((message) => message.body)),
    };
    env = { ...env, DB: counter.db, PROJECTFLARE_QUEUE: queue as never };

    const measure = async (change: object) => {
      counter.counts.calls = 0;
      counter.counts.statements = 0;
      const result = await patch("prj_a", { taskIds, patch: change });
      expect(result.status).toBe(200);
      expect(result.body).toHaveLength(100);
      return { ...counter.counts };
    };
    const fields = await measure({ priority: "high", status: "doing" });
    const assignee = await measure({ assigneeUserId: editor });
    console.info(
      `bulk change of 100 tasks on D1: priority+status ${JSON.stringify(fields)}, assignee ${JSON.stringify(assignee)}`,
    );
    expect(await db.all("SELECT id FROM task_events WHERE field = 'assignee_user_id'")).toHaveLength(100);
    // One message per changed task, each row marked sent.
    expect(sent).toHaveLength(200);
    expect(await db.all("SELECT id FROM outbox_messages WHERE dispatched_at IS NULL")).toEqual([]);
    // Before the change was batched: 509 calls (809 statements), and 706 (906) with the assignee.
    for (const counts of [fields, assignee]) {
      expect(counts.calls).toBeLessThanOrEqual(15);
      expect(counts.statements).toBeLessThanOrEqual(160);
    }
  });
});
