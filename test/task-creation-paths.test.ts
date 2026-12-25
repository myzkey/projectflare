import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/** A task made in the app, by a generic webhook or from a GitHub issue goes the same way. */
describe.each(testDialects)("task creation paths on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function api(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method: init.method ?? "GET",
        headers: {
          "CF-Access-Authenticated-User-Email": "owner@example.com",
          "content-type": "application/json",
          ...init.headers,
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  const taskByTitle = async (title: string) =>
    (await db.get("SELECT * FROM tasks WHERE title = ?", title)) as Record<string, any>;
  const eventsOf = async (taskId: string) =>
    (await db.all(
      "SELECT field, source, actor_type FROM task_events WHERE task_id = ? ORDER BY field",
      taskId,
    )) as any[];
  const notifications = async () =>
    (await db.all("SELECT title, body FROM notifications WHERE project_id = 'prj_x' ORDER BY created_at")) as any[];

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    // Development mode takes GitHub webhooks without a secret; without a queue everything runs at once.
    env = { ...db.env, AUTH_MODE: "development" } as Env;
    if ((await api("/api/me")).status !== 200) throw new Error("sign-in failed");
    // No status has the id "todo": a task must still get one of the project's.
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('prj_x', 'ws_demo', 'X', 'x', 'X');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('st_a', 'prj_x', 'A', '#64748b', 1, 0, 0),
      ('st_b', 'prj_x', 'B', '#64748b', 2, 0, 0),
      ('st_c', 'prj_x', 'C', '#64748b', 3, 1, 0);
    INSERT INTO github_integrations (id, workspace_id) VALUES ('ghi_1', 'ws_demo');
    INSERT INTO github_repositories (id, github_integration_id, project_id, owner, name, repository_url)
      VALUES ('ghr_1', 'ghi_1', 'prj_x', 'acme', 'app', 'https://github.com/acme/app');
  `);
    const rule = await api("/api/projects/prj_x/automations", {
      method: "POST",
      body: {
        name: "New means urgent",
        trigger: { type: "task.created" },
        actions: [{ type: "set_priority", priority: "urgent" }],
      },
    });
    if (rule.status !== 201) throw new Error(JSON.stringify(rule.body));
  });

  async function viaGitHub(title: string, state: "open" | "closed", number: number) {
    const response = await worker.fetch(
      new Request("http://pf.test/api/github/webhook", {
        method: "POST",
        headers: { "content-type": "application/json", "x-github-event": "issues" },
        body: JSON.stringify({
          repository: { full_name: "acme/app" },
          action: "opened",
          issue: { number, title, html_url: `https://github.com/acme/app/issues/${number}`, state },
        }),
      }),
      env,
    );
    expect(response.status).toBe(202);
  }

  it("records the creation, runs task.created automations and notifies once, on every path", async () => {
    expect((await api("/api/projects/prj_x/tasks", { method: "POST", body: { title: "From REST" } })).status).toBe(201);

    const endpoint = await api("/api/projects/prj_x/webhook-endpoints", { method: "POST", body: { name: "Alerts" } });
    const generic = await api(`/api/webhooks/generic/${endpoint.body.id}`, {
      method: "POST",
      headers: { authorization: `Bearer ${endpoint.body.token}` },
      body: { title: "From a webhook" },
    });
    expect(generic.status).toBe(202);

    await viaGitHub("From GitHub", "open", 1);

    for (const [title, source] of [
      ["From REST", "ui"],
      ["From a webhook", "webhook"],
      ["From GitHub", "webhook"],
    ] as const) {
      const task = await taskByTitle(title);
      expect(task, title).toMatchObject({ status: "st_a", priority: "urgent" });
      const events = await eventsOf(task.id);
      expect(
        events.filter((event) => event.field === "created"),
        title,
      ).toEqual([{ field: "created", source, actor_type: source === "ui" ? "user" : "system" }]);
      expect(
        events.filter((event) => event.field === "priority"),
        title,
      ).toEqual([{ field: "priority", source: "automation", actor_type: "automation" }]);
    }
    // One notification per task created, the same for every path.
    expect((await notifications()).filter((notification) => notification.title === "Task created")).toHaveLength(3);
    expect(await notifications()).toHaveLength(3);
  });

  it("creates a closed issue as finished, in the first done status", async () => {
    await viaGitHub("Old bug", "closed", 2);
    const task = await taskByTitle("Old bug");
    expect(task).toMatchObject({ status: "st_c", progress: 100 });
    expect(task.completed_at).toBeTruthy();
  });
});
