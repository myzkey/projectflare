import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { signIn } from "./support/api";

/** Invalid values on the REST and MCP write paths: each is refused with 400 (or 409 at a limit), nothing is stored. */
describe.each(testDialects)("value objects on the write paths on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };

  async function send(method: string, path: string, body?: BodyInit, headers: Record<string, string> = {}) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, { method, headers: { ...owner, ...headers }, body }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }
  const api = (method: string, path: string, body?: unknown) =>
    send(method, path, body === undefined ? undefined : JSON.stringify(body), { "content-type": "application/json" });

  /** Every probe answers 400 (or the given status) with its code, and no internal message. */
  async function expectRefused(probes: [string, string, unknown, string, number?][]) {
    const wrong = [];
    for (const [method, path, body, error, status = 400] of probes) {
      const response = await api(method, path, body);
      if (response.status !== status || response.body?.error !== error) {
        wrong.push(
          `${method} ${path} ${JSON.stringify(body)?.slice(0, 80)} -> ${response.status} ${JSON.stringify(response.body)}`,
        );
      }
    }
    expect(wrong).toEqual([]);
  }

  const one = async (sql: string, ...params: unknown[]) => (await db.get(sql, ...params)) as Record<string, any>;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await signIn(env);
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug, key, last_task_number) VALUES ('prj_a', 'ws_demo', 'A', 'a', 'A', 3);
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0), ('done', 'prj_a', 'Done', '#16a34a', 2, 1, 0);
    INSERT INTO tasks (id, project_id, title, status, number, starts_on, due_on) VALUES
      ('tsk_a', 'prj_a', 'A', 'todo', 1, '2026-03-01', '2026-03-10'),
      ('tsk_b', 'prj_a', 'B', 'todo', 2, NULL, NULL),
      ('tsk_c', 'prj_a', 'C', 'todo', 3, NULL, NULL);
  `);
  });

  it("A1: refuses a task whose start is after its due date, on create and on a merged update (REST and MCP)", async () => {
    await expectRefused([
      [
        "POST",
        "/api/projects/prj_a/tasks",
        { title: "N", startsOn: "2026-05-02", dueOn: "2026-05-01" },
        "due_before_start",
      ],
      ["PATCH", "/api/tasks/tsk_a", { dueOn: "2026-02-28" }, "due_before_start"],
      ["PATCH", "/api/tasks/tsk_a", { startsOn: "2026-03-11" }, "due_before_start"],
      [
        "PATCH",
        "/api/projects/prj_a/tasks",
        { taskIds: ["tsk_a"], patch: { due_on: "2026-01-01" } },
        "due_before_start",
      ],
    ]);
    expect(await one("SELECT starts_on, due_on, version FROM tasks WHERE id = 'tsk_a'")).toMatchObject({
      starts_on: "2026-03-01",
      due_on: "2026-03-10",
      version: 1,
    });
    // Moving both together, or clearing one, is fine.
    expect((await api("PATCH", "/api/tasks/tsk_a", { startsOn: "2026-04-01", dueOn: "2026-04-02" })).status).toBe(200);
    expect((await api("PATCH", "/api/tasks/tsk_a", { startsOn: null, dueOn: "2026-01-01" })).status).toBe(200);

    const token = await api("POST", "/api/workspaces/ws_demo/api-tokens", { name: "agent", accessLevel: "write" });
    const mcp = await worker.fetch(
      new Request("http://pf.test/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2025-06-18",
          authorization: `Bearer ${token.body.token}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "projectflare.tasks.create",
            arguments: { projectId: "prj_a", title: "M", startsOn: "2026-05-02", dueOn: "2026-05-01" },
          },
        }),
      }),
      env,
    );
    expect(((await mcp.json()) as any).result).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "due_before_start" } },
    });
    expect(await one("SELECT COUNT(*) AS n FROM tasks WHERE title IN ('N', 'M')")).toMatchObject({ n: 0 });
  });

  it("A2: stores a project's dates as the days they are, in order", async () => {
    const created = await api("POST", "/api/workspaces/ws_demo/projects", {
      name: "Dated",
      startsOn: "2026-12-23 10:00:00+09:00",
      dueOn: "2026-12-24T00:00:00Z",
    });
    expect(created.status).toBe(201);
    expect(await one("SELECT starts_on, due_on FROM projects WHERE id = ?", created.body.id)).toEqual({
      starts_on: "2026-12-23",
      due_on: "2026-12-24",
    });
    expect((await api("PATCH", `/api/projects/${created.body.id}`, { dueOn: "2026-12-30T09:00:00Z" })).status).toBe(
      200,
    );
    expect(await one("SELECT due_on FROM projects WHERE id = ?", created.body.id)).toEqual({ due_on: "2026-12-30" });
    await expectRefused([
      [
        "POST",
        "/api/workspaces/ws_demo/projects",
        { name: "X", startsOn: "2026-02-02", dueOn: "2026-02-01" },
        "due_before_start",
      ],
      ["PATCH", `/api/projects/${created.body.id}`, { dueOn: "2026-12-01" }, "due_before_start"],
      ["PATCH", `/api/projects/${created.body.id}`, { startsOn: "2026-02-31" }, "invalid_date"],
    ]);
    expect(await one("SELECT COUNT(*) AS n FROM projects WHERE name = 'X'")).toEqual({ n: 0 });
  });

  it("A3: refuses a milestone date that does not exist", async () => {
    await expectRefused([
      ["POST", "/api/projects/prj_a/milestones", { name: "M", dueOn: "2026-02-31" }, "milestone_due_invalid"],
      ["POST", "/api/projects/prj_a/milestones", { name: "M", dueOn: 20260101 }, "milestone_due_invalid"],
    ]);
    expect(await db.all("SELECT id FROM task_milestones WHERE project_id = 'prj_a'")).toEqual([]);
    const made = await api("POST", "/api/projects/prj_a/milestones", { name: "M", dueOn: "2026-02-28" });
    expect(made).toMatchObject({ status: 201, body: { dueOn: "2026-02-28" } });
    await expectRefused([
      ["PATCH", `/api/projects/prj_a/milestones/${made.body.id}`, { dueOn: "2026-04-31" }, "milestone_due_invalid"],
    ]);
  });

  it("A4: answers wrong types with 400, never 500", async () => {
    await api("POST", "/api/projects/prj_a/categories", { name: "Design" });
    await expectRefused([
      ["POST", "/api/projects/prj_a/statuses", { name: 123 }, "invalid_field"],
      ["POST", "/api/projects/prj_a/statuses", { name: "s".repeat(61) }, "value_too_long"],
      ["POST", "/api/projects/prj_a/statuses", { name: "Blocked", isDone: "false" }, "invalid_field"],
      ["POST", "/api/projects/prj_a/statuses", { name: "Blocked", is_archived: "true" }, "invalid_field"],
      ["POST", "/api/projects/prj_a/statuses", { name: "Blocked", isReview: "yes" }, "invalid_field"],
      ["PATCH", "/api/projects/prj_a/statuses/todo", { is_review: 2 }, "invalid_field"],
      ["PATCH", "/api/projects/prj_a/statuses/todo", { position: "abc" }, "invalid_field"],
      ["PATCH", "/api/projects/prj_a/statuses/todo", { position: 1e20 }, "invalid_field"],
      ["PATCH", "/api/projects/prj_a/statuses/todo", { position: 3e9 }, "invalid_field"],
      ["PATCH", "/api/projects/prj_a/statuses/todo", { position: 1.5 }, "invalid_field"],
      ["PATCH", "/api/projects/prj_a/statuses/todo", { isDone: "false" }, "invalid_field"],
      ["POST", "/api/projects/prj_a/milestones", { name: 123 }, "invalid_field"],
      ["POST", "/api/projects/prj_a/categories", { name: 123 }, "invalid_field"],
      ["POST", "/api/projects/prj_a/categories", { name: "Build", color: 5 }, "category_color_invalid"],
      ["POST", "/api/tasks/tsk_a/dependencies", { dependsOnTaskId: 1 }, "invalid_field"],
      ["PATCH", "/api/projects/prj_a", { icon: 1 }, "invalid_field"],
      ["PATCH", "/api/projects/prj_a", { color: {} }, "invalid_field"],
      ["POST", "/api/workspaces/ws_demo/projects", { name: "P", members: [null] }, "invalid_field"],
      ["POST", "/api/workspaces/ws_demo/projects", { name: "P", members: "everyone" }, "invalid_field"],
      ["POST", "/api/workspaces", { name: 1 }, "invalid_field"],
      ["POST", "/api/workspaces", { name: "w".repeat(201) }, "value_too_long"],
      ["PATCH", "/api/workspaces/ws_demo", { name: 1 }, "invalid_field"],
      ["PATCH", "/api/workspaces/ws_demo", { name: "w".repeat(201) }, "value_too_long"],
    ]);
    expect(await one("SELECT COUNT(*) AS n FROM task_statuses WHERE project_id = 'prj_a'")).toEqual({ n: 2 });
    expect(await one("SELECT position, is_done FROM task_statuses WHERE id = 'todo'")).toEqual({
      position: 1,
      is_done: 0,
    });
    expect(await one("SELECT COUNT(*) AS n FROM projects WHERE name = 'P'")).toEqual({ n: 0 });

    // Real booleans, and the 0 or 1 the API returns (the web app sends those back), still work.
    const status = await api("POST", "/api/projects/prj_a/statuses", { name: "Shipped", isDone: true });
    expect(status).toMatchObject({ status: 201, body: { isDone: 1 } });
    expect(
      (await api("PATCH", `/api/projects/prj_a/statuses/${status.body.id}`, { is_done: 0, position: 3 })).status,
    ).toBe(200);
    expect(await one("SELECT is_done, position FROM task_statuses WHERE id = ?", status.body.id)).toEqual({
      is_done: 0,
      position: 3,
    });
    // A workspace name: trimmed, at most 200 characters.
    expect((await api("PATCH", "/api/workspaces/ws_demo", { name: ` ${"w".repeat(200)} ` })).status).toBe(200);
    expect(await one("SELECT name FROM workspaces WHERE id = 'ws_demo'")).toEqual({ name: "w".repeat(200) });
  });

  it("refuses a status colour that is not #rrggbb, and keeps the stored one", async () => {
    await expectRefused([
      ["PATCH", "/api/projects/prj_a/statuses/done", { color: "red" }, "task_status_color_invalid"],
      ["PATCH", "/api/projects/prj_a/statuses/done", { color: "#fff" }, "task_status_color_invalid"],
      ["PATCH", "/api/projects/prj_a/statuses/done", { color: 5 }, "task_status_color_invalid"],
      ["PATCH", "/api/projects/prj_a/statuses/done", { color: "" }, "task_status_color_invalid"],
      ["POST", "/api/projects/prj_a/statuses", { name: "Blocked", color: "red" }, "task_status_color_invalid"],
    ]);
    expect(await one("SELECT color FROM task_statuses WHERE project_id = 'prj_a' AND id = 'done'")).toEqual({
      color: "#16a34a",
    });
    expect(await one("SELECT COUNT(*) AS n FROM task_statuses WHERE project_id = 'prj_a'")).toEqual({ n: 2 });

    // No colour sent: a rename keeps the stored one, and a new status takes the default.
    expect((await api("PATCH", "/api/projects/prj_a/statuses/done", { name: "Shipped", color: null })).status).toBe(
      200,
    );
    expect(await one("SELECT name, color FROM task_statuses WHERE project_id = 'prj_a' AND id = 'done'")).toEqual({
      name: "Shipped",
      color: "#16a34a",
    });
    expect((await api("POST", "/api/projects/prj_a/statuses", { name: "Blocked" })).body.color).toBe("#64748b");
    // A valid one is stored in lower case, as a category's is.
    expect((await api("PATCH", "/api/projects/prj_a/statuses/done", { color: "#DC2626" })).body.color).toBe("#dc2626");
  });

  it("A4: answers an upload that is not multipart form data with 400", async () => {
    const response = await send("POST", "/api/tasks/tsk_a/attachments", "not a form", {
      "content-type": "multipart/form-data; boundary=nope",
    });
    expect(response).toMatchObject({ status: 400, body: { error: "invalid_form_data" } });
  });

  it("A5: refuses a dependency that closes a loop", async () => {
    expect((await api("POST", "/api/tasks/tsk_a/dependencies", { dependsOnTaskId: "tsk_b" })).status).toBe(201);
    expect((await api("POST", "/api/tasks/tsk_b/dependencies", { dependsOnTaskId: "tsk_c" })).status).toBe(201);
    await expectRefused([
      ["POST", "/api/tasks/tsk_b/dependencies", { dependsOnTaskId: "tsk_a" }, "dependency_cycle"],
      ["POST", "/api/tasks/tsk_c/dependencies", { dependsOnTaskId: "tsk_a" }, "dependency_cycle"],
    ]);
    expect(
      await one("SELECT COUNT(*) AS n FROM task_dependencies WHERE task_id IN ('tsk_a', 'tsk_b', 'tsk_c')"),
    ).toEqual({ n: 2 });
  });

  it("A6: refuses NUL, control characters and broken text in every kind of text", async () => {
    const nul = "a\u0000b";
    const lone = "a\uD800b";
    await expectRefused([
      ["POST", "/api/projects/prj_a/tasks", { title: nul }, "invalid_text"],
      ["PATCH", "/api/tasks/tsk_a", { description: lone }, "invalid_text"],
      ["PATCH", "/api/tasks/tsk_a", { tags: ["ok", "b\u0007d"] }, "invalid_text"],
      ["POST", "/api/tasks/tsk_a/comments", { body: nul }, "invalid_text"],
      ["POST", "/api/workspaces/ws_demo/projects", { name: lone }, "invalid_text"],
      ["PATCH", "/api/projects/prj_a", { description: nul }, "invalid_text"],
      ["POST", "/api/projects/prj_a/milestones", { name: "M\nN" }, "invalid_text"],
      ["POST", "/api/projects/prj_a/categories", { name: nul }, "invalid_text"],
      ["POST", "/api/projects/prj_a/statuses", { name: nul }, "invalid_text"],
      ["PATCH", "/api/workspaces/ws_demo", { name: nul }, "invalid_text"],
      ["POST", "/api/projects/prj_a/wiki", { title: "W", bodyMarkdown: nul }, "invalid_text"],
      ["POST", "/api/projects/prj_a/task-templates", { name: nul }, "invalid_text"],
      [
        "POST",
        "/api/projects/prj_a/views",
        { name: nul, layout: "board", state: { version: 1, params: {} } },
        "invalid_text",
      ],
    ]);
    expect(await one("SELECT COUNT(*) AS n FROM tasks WHERE project_id = 'prj_a'")).toEqual({ n: 3 });
    expect(await one("SELECT COUNT(*) AS n FROM task_comments WHERE task_id = 'tsk_a'")).toEqual({ n: 0 });
    // Line breaks and tabs in long text are fine.
    expect((await api("PATCH", "/api/tasks/tsk_a", { description: "a\n\tb\r\n" })).status).toBe(200);
  });

  it("A7: keeps link fields to http and https", async () => {
    await expectRefused([
      ["POST", "/api/projects/prj_a/tasks", { title: "N", external_url: "javascript:alert(1)" }, "invalid_url"],
      ["POST", "/api/projects/prj_a/tasks", { title: "N", github_issue_url: "data:text/html,x" }, "invalid_url"],
      ["POST", "/api/projects/prj_a/tasks", { title: "N", backlog_issue_url: "file:///etc/passwd" }, "invalid_url"],
      ["PATCH", "/api/projects/prj_a", { githubRepositoryUrl: "javascript:alert(1)" }, "invalid_url"],
      ["POST", "/api/workspaces/ws_demo/projects", { name: "P", githubRepositoryUrl: "ftp://x.test" }, "invalid_url"],
    ]);
    const task = await api("POST", "/api/projects/prj_a/tasks", {
      title: "N",
      external_url: " https://example.com/1 ",
    });
    expect(task.status).toBe(201);
    expect(await one("SELECT external_url FROM tasks WHERE id = ?", task.body.id)).toEqual({
      external_url: "https://example.com/1",
    });
    expect((await api("PATCH", "/api/projects/prj_a", { githubRepositoryUrl: "https://github.com/a/b" })).status).toBe(
      200,
    );
    expect((await api("PATCH", "/api/projects/prj_a", { githubRepositoryUrl: "" })).status).toBe(200);
    expect(await one("SELECT github_repository_url FROM projects WHERE id = 'prj_a'")).toEqual({
      github_repository_url: null,
    });
  });

  it("A9: caps statuses, templates and shared saved views per project with 409", async () => {
    const rows = (n: number) => `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${n})`;
    await db.exec(`${rows(48)}
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived)
      SELECT 'st' || i, 'prj_a', 'Status ' || i, '#64748b', i + 2, 0, 0 FROM n;`);
    await db.exec(`${rows(100)}
      INSERT INTO task_templates (id, project_id, name, position, created_at, updated_at)
      SELECT 'tpl' || i, 'prj_a', 'Template ' || i, i, '2026-01-01', '2026-01-01' FROM n;`);
    await db.exec(`${rows(50)}
      INSERT INTO saved_views (id, project_id, owner_user_id, name, layout, state_json, position, created_at, updated_at)
      SELECT 'view' || i, 'prj_a', NULL, 'View ' || i, 'board', '{"version":1,"params":{}}', i, '2026-01-01', '2026-01-01' FROM n;`);
    const state = { version: 1, params: {} };
    await expectRefused([
      ["POST", "/api/projects/prj_a/statuses", { name: "One more" }, "task_status_limit_reached", 409],
      ["POST", "/api/projects/prj_a/task-templates", { name: "One more" }, "template_limit_reached", 409],
      [
        "POST",
        "/api/projects/prj_a/views",
        { name: "One more", layout: "board", state, shared: true },
        "saved_view_limit_reached",
        409,
      ],
    ]);
    expect((await api("POST", "/api/projects/prj_a/statuses", { name: "x" })).body).toMatchObject({
      limit: "taskStatusesPerProject",
      max: 50,
    });
    // One's own views are another group.
    expect((await api("POST", "/api/projects/prj_a/views", { name: "Mine", layout: "board", state })).status).toBe(201);
  });
});
