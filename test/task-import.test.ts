import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe.each(testDialects)("importing tasks on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  const importId = "import_0001";

  async function api(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: {
          "CF-Access-Authenticated-User-Email": "owner@example.com",
          ...(body ? { "content-type": "application/json" } : {}),
          ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }
  const send = (rows: unknown[], extra: Record<string, unknown> = {}) =>
    api("POST", "/api/projects/prj_i/tasks/import", { importId, rows, ...extra });
  const tasks = () =>
    db.all<{ title: string; status: string; priority: string; due_on: string | null; source: string; number: number }>(
      "SELECT title, status, priority, due_on, source, number FROM tasks WHERE project_id = 'prj_i' ORDER BY number",
    );

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    const me = await api("GET", "/api/me");
    if (me.status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('prj_i', 'ws_demo', 'I', 'i', 'IMP');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_i', 'Todo', '#64748b', 1, 0, 0), ('done', 'prj_i', 'Done', '#16a34a', 2, 1, 0);
      INSERT INTO task_categories (id, project_id, name, color) VALUES ('cat_ops', 'prj_i', 'Ops', '#000000');
      INSERT INTO users (id, email, name) VALUES ('usr_dev', 'dev@example.com', 'Dev Person');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_dev', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_i', 'usr_dev', 'editor');
    `);
  });

  it("checks rows in a dry run without writing, with each error by line and field", async () => {
    const checked = await send(
      [
        {
          line: 2,
          title: "Ship it",
          status: "done",
          priority: "高",
          assignee: "dev@example.com",
          dueOn: "2026/03/05 10:00",
          category: "ops",
          milestone: "v1",
          tags: "a, b, a",
        },
        {
          line: 3,
          title: "",
          status: "Nope",
          priority: "huge",
          assignee: "stranger@example.com",
          startsOn: "2026-02-30",
        },
        { line: 4, title: "By name", assignee: "dev person", category: "New area" },
      ],
      { dryRun: true },
    );
    expect(checked.status).toBe(200);
    expect(checked.body.rows).toEqual([
      { line: 2, result: "ok", errors: [], warnings: [] },
      {
        line: 3,
        result: "error",
        errors: [
          { field: "title", code: "title_required" },
          { field: "status", code: "status_not_found" },
          { field: "priority", code: "priority_invalid" },
          { field: "assignee", code: "assignee_not_member" },
          { field: "startsOn", code: "date_invalid" },
        ],
        warnings: [],
      },
      { line: 4, result: "ok", errors: [], warnings: [] },
    ]);
    expect(checked.body.newCategories).toEqual(["New area"]);
    expect(checked.body.newMilestones).toEqual(["v1"]);
    expect(await tasks()).toEqual([]);
  });

  it("writes the rows that pass, in order, making missing categories and milestones once", async () => {
    const written = await send([
      {
        line: 2,
        title: "First",
        status: "Done",
        priority: "urgent",
        dueOn: "2026-03-05",
        milestone: "v1",
        category: "Ops",
      },
      { line: 3, title: "Broken", status: "Gone" },
      { line: 4, title: "Second", milestone: "V1", category: "New area", tags: "x,y" },
    ]);
    expect(written.body.rows.map((row: { result: string }) => row.result)).toEqual(["ok", "error", "ok"]);
    expect(written.body.rows[0].taskId).toBeTruthy();
    expect(await tasks()).toEqual([
      { title: "First", status: "done", priority: "urgent", due_on: "2026-03-05", source: "import", number: 1 },
      { title: "Second", status: "todo", priority: "medium", due_on: null, source: "import", number: 2 },
    ]);
    const milestones = await db.all<{ name: string }>("SELECT name FROM task_milestones WHERE project_id = 'prj_i'");
    expect(milestones.map((row) => row.name)).toEqual(["v1"]);
    const categories = await db.all<{ name: string }>(
      "SELECT name FROM task_categories WHERE project_id = 'prj_i' ORDER BY name",
    );
    expect(categories.map((row) => row.name)).toEqual(["New area", "Ops"]);
    const events = await db.all<{ source: string; operation_id: string }>(
      "SELECT source, operation_id FROM task_events WHERE field = 'created' AND project_id = 'prj_i'",
    );
    expect(events).toEqual([
      { source: "import", operation_id: importId },
      { source: "import", operation_id: importId },
    ]);
    const done = await db.get<{ completed_at: string | null }>("SELECT completed_at FROM tasks WHERE title = 'First'");
    expect(done?.completed_at).toBeTruthy();
  });

  it("sends every imported task's follow-up work on together, and keeps it for the cron when that fails", async () => {
    const batches: unknown[][] = [];
    let failing = false;
    const queue = {
      send: async () => {
        throw new Error("sent one by one");
      },
      sendBatch: async (messages: { body: unknown }[]) => {
        if (failing) throw new Error("queue down");
        batches.push(messages.map((message) => message.body));
      },
    };
    env = { ...env, PROJECTFLARE_QUEUE: queue as never };
    const rows = Array.from({ length: 3 }, (_, index) => ({ line: index + 2, title: `Task ${index + 1}` }));
    expect((await send(rows)).status).toBe(200);
    const outbox = () =>
      db.all<{ id: string; dispatched_at: string | null; attempts: number }>(
        "SELECT id, dispatched_at, attempts FROM outbox_messages ORDER BY created_at, id",
      );
    // One batch, one message per task, every row marked sent.
    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(3);
    const sent = await outbox();
    expect(sent).toHaveLength(3);
    expect(new Set(batches[0].map((body: any) => body.id))).toEqual(new Set(sent.map((row) => row.id)));
    expect(sent.every((row) => row.dispatched_at)).toBe(true);

    failing = true;
    expect((await api("POST", "/api/projects/prj_i/tasks/import", { importId: "import_0002", rows })).status).toBe(200);
    const kept = (await outbox()).filter((row) => !sent.some((done) => done.id === row.id));
    expect(kept).toHaveLength(3);
    for (const row of kept) expect([row.dispatched_at, Number(row.attempts)]).toEqual([null, 1]);
  });

  it("refuses rows with a tag, or a new category or milestone name, past its limit", async () => {
    const checked = await send([
      { line: 2, title: "Tag", tags: `ok, ${"t".repeat(51)}` },
      { line: 3, title: "Category", category: "c".repeat(61) },
      { line: 4, title: "Milestone", milestone: "m".repeat(121) },
      { line: 5, title: "Fine", tags: "t".repeat(50), category: "c".repeat(60), milestone: "m".repeat(120) },
    ]);
    expect(checked.status).toBe(200);
    expect(checked.body.rows.map((row: any) => [row.line, row.result, row.errors])).toEqual([
      [2, "error", [{ field: "tags", code: "tag_too_long" }]],
      [3, "error", [{ field: "category", code: "category_name_too_long" }]],
      [4, "error", [{ field: "milestone", code: "milestone_name_too_long" }]],
      [5, "ok", []],
    ]);
    expect((await tasks()).map((task) => task.title)).toEqual(["Fine"]);
    expect(await db.all("SELECT name FROM task_categories WHERE project_id = 'prj_i' AND id <> 'cat_ops'")).toEqual([
      { name: "c".repeat(60) },
    ]);
    expect(await db.all("SELECT name FROM task_milestones WHERE project_id = 'prj_i'")).toEqual([
      { name: "m".repeat(120) },
    ]);
  });

  it("skips rows whose key is one of the project's tasks and warns about likely duplicates", async () => {
    await send([{ line: 2, title: "Existing", dueOn: "2026-04-01" }]);
    const again = await send(
      [
        { line: 2, key: "IMP-1", title: "Existing", dueOn: "2026-04-01" },
        { line: 3, key: "OTHER-1", title: "Existing", dueOn: "2026-04-01" },
        { line: 4, title: "Fresh" },
        { line: 5, title: "fresh" },
      ],
      { dryRun: true },
    );
    expect(again.body.rows.map((row: { result: string }) => row.result)).toEqual([
      "skipped",
      "warning",
      "ok",
      "warning",
    ]);
    expect(again.body.rows[0].warnings).toEqual([{ field: "key", code: "task_exists" }]);
  });

  it("finds keys and likely duplicates as JavaScript compares them, whatever the case or script, within and across chunks", async () => {
    // Tasks written straight to the database: titles SQL's lower() and trim() do not fold as JavaScript does.
    await db.exec(`
      INSERT INTO tasks (id, project_id, title, status, due_on, number) VALUES
        ('t1', 'prj_i', 'ÄRGER', 'todo', NULL, 1),
        ('t2', 'prj_i', 'İstanbul', 'todo', '2026-05-01', 2),
        ('t3', 'prj_i', '${"\t"}Padded Ünï ', 'todo', NULL, 3),
        ('t4', 'prj_i', 'Mixed Case', 'todo', '', 4),
        ('t5', 'prj_i', '設計レビュー', 'todo', NULL, 5),
        ('t6', 'prj_i', 'Key', 'todo', '2026-06-01', 6),
        ('t7', 'prj_i', '  Spaced  ', 'todo', NULL, 7);
      UPDATE projects SET last_task_number = 7 WHERE id = 'prj_i';
    `);
    const rows = [
      { line: 2, title: "ärger" },
      { line: 3, title: "İSTANBUL", dueOn: "2026-05-01" },
      { line: 4, title: "istanbul", dueOn: "2026-05-01" },
      { line: 5, title: "padded ünï" },
      { line: 6, title: "mixed case" },
      { line: 7, title: "Mixed Case", dueOn: "2026-01-01" },
      { line: 8, title: "設計レビュー" },
      { line: 9, title: "設計" },
      { line: 10, title: "\u212Aey", dueOn: "2026/06/01" },
      { line: 11, title: "spaced" },
      { line: 12, title: "New one" },
      { line: 13, title: "new ONE " },
      { line: 14, key: " imp-3 ", title: "Kept by key" },
      { line: 15, key: "IMP-03", title: "Not a key" },
      { line: 16, key: "IMP-99", title: "No such task" },
    ];
    const expected = [
      "warning",
      "warning",
      "ok",
      "warning",
      "warning",
      "ok",
      "warning",
      "ok",
      "warning",
      "warning",
      "ok",
      "warning",
      "skipped",
      "ok",
      "ok",
    ];
    const dry = await send(rows, { dryRun: true });
    expect(dry.body.rows.map((row: { result: string }) => row.result)).toEqual(expected);
    // The real run answers as the dry run did, and writes the rows that pass.
    const real = await send(rows);
    expect(real.body.rows.map(({ taskId: _taskId, ...row }: { taskId?: string }) => row)).toEqual(dry.body.rows);
    expect((await tasks()).length).toBe(7 + 14);

    // The next chunk sees what the last one made, by key and by title.
    const next = await api("POST", "/api/projects/prj_i/tasks/import", {
      importId,
      rows: [
        { line: 17, key: "IMP-8", title: "Anything" },
        { line: 18, key: "imp-21", title: "Anything" },
        { line: 19, title: "NEW ONE" },
        { line: 20, title: "Not a key" },
        { line: 21, title: "Brand new" },
      ],
      dryRun: true,
    });
    expect(next.body.rows.map((row: { result: string }) => row.result)).toEqual([
      "skipped",
      "skipped",
      "warning",
      "warning",
      "ok",
    ]);
  });

  it("refuses viewers, read-only tokens, too many rows and a bad import id, and audits an import once", async () => {
    await db.exec(`
      INSERT INTO users (id, email, name) VALUES ('usr_v', 'viewer@example.com', 'Viewer');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_v', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_i', 'usr_v', 'viewer');
    `);
    const row = { line: 2, title: "X" };
    expect((await send([row], { dryRun: true })).status).toBe(200);
    const viewer = await api(
      "POST",
      "/api/projects/prj_i/tasks/import",
      { importId, rows: [row] },
      {
        "CF-Access-Authenticated-User-Email": "viewer@example.com",
      },
    );
    expect(viewer.status).toBe(403);
    const token = (await api("POST", "/api/workspaces/ws_demo/api-tokens", { name: "reader", accessLevel: "read" }))
      .body.token;
    const byToken = await worker.fetch(
      new Request("http://pf.test/api/projects/prj_i/tasks/import", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ importId, rows: [row] }),
      }),
      env,
    );
    expect([401, 403]).toContain(byToken.status);
    expect((await send(Array.from({ length: 101 }, (_, index) => ({ line: index + 2, title: "X" })))).body.error).toBe(
      "import_too_many_rows",
    );
    expect((await api("POST", "/api/projects/prj_i/tasks/import", { importId: "x", rows: [row] })).body.error).toBe(
      "import_id_invalid",
    );
    expect(await tasks()).toEqual([]);

    await send([row, { line: 3, title: "Y" }]);
    const finish = { importId, fileName: "tasks.csv", skipped: 1, failed: 0, newCategories: [], newMilestones: [] };
    expect((await api("POST", "/api/projects/prj_i/tasks/import/finish", finish)).body).toEqual({ created: 2 });
    await api("POST", "/api/projects/prj_i/tasks/import/finish", finish);
    const audits = await db.all<{ metadata_json: string }>(
      "SELECT metadata_json FROM audit_logs WHERE action = 'tasks.imported'",
    );
    expect(audits).toHaveLength(1);
    expect(JSON.parse(audits[0]!.metadata_json)).toMatchObject({
      importId,
      fileName: "tasks.csv",
      created: 2,
      skipped: 1,
    });
  });

  it("binds an import to the person who started it: nobody else adds to it or writes its audit entry", async () => {
    const asDev = { "CF-Access-Authenticated-User-Email": "dev@example.com" };
    const finish = { importId, fileName: "tasks.csv", skipped: 0, failed: 0, newCategories: [], newMilestones: [] };
    await send([{ line: 2, title: "Mine" }]);

    // Another editor who read the id in a task's history.
    const claim = await api(
      "POST",
      "/api/projects/prj_i/tasks/import/finish",
      { ...finish, fileName: "cleanup.csv" },
      asDev,
    );
    expect(claim).toMatchObject({ status: 403, body: { error: "import_not_owned" } });
    const add = await api(
      "POST",
      "/api/projects/prj_i/tasks/import",
      { importId, rows: [{ line: 3, title: "Theirs" }] },
      asDev,
    );
    expect(add).toMatchObject({ status: 403, body: { error: "import_not_owned" } });
    expect((await tasks()).map((task) => task.title)).toEqual(["Mine"]);

    expect((await api("POST", "/api/projects/prj_i/tasks/import/finish", finish)).body).toEqual({ created: 1 });
    const audits = await db.all<{ actor_user_id: string; metadata_json: string }>(
      "SELECT a.actor_user_id, a.metadata_json FROM audit_logs a JOIN users u ON u.id = a.actor_user_id WHERE a.action = 'tasks.imported' AND u.email = 'owner@example.com'",
    );
    expect(audits).toHaveLength(1);
    expect(JSON.parse(audits[0]!.metadata_json)).toMatchObject({ fileName: "tasks.csv", created: 1 });

    // Finished: it takes no more tasks, and the other editor still cannot finish it.
    expect((await send([{ line: 4, title: "Late" }])).body.error).toBe("import_finished");
    expect((await api("POST", "/api/projects/prj_i/tasks/import/finish", finish, asDev)).status).toBe(403);
    expect(await db.all("SELECT id FROM audit_logs WHERE action = 'tasks.imported'")).toHaveLength(1);
  });

  it("does not let an import id that someone else finished be taken over", async () => {
    const asDev = { "CF-Access-Authenticated-User-Email": "dev@example.com" };
    const finish = { importId, fileName: "a.csv", skipped: 1, failed: 0, newCategories: [], newMilestones: [] };
    // An import whose rows were all skipped: finished, with no tasks.
    expect((await api("POST", "/api/projects/prj_i/tasks/import/finish", finish, asDev)).body).toEqual({ created: 0 });
    expect((await send([{ line: 2, title: "X" }])).body.error).toBe("import_not_owned");
    expect((await api("POST", "/api/projects/prj_i/tasks/import/finish", finish)).status).toBe(403);
    expect(await tasks()).toEqual([]);
  });
});
