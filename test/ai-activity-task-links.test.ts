/**
 * Links between AI activities and tasks (#99, docs/ai-activity.md "Links to tasks"): made and removed by hand, by a
 * project's editors, only within the project, changing nothing of either, and gone with either. D1 and PostgreSQL.
 */
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe.each(testDialects)("AI activity links to tasks on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  let token: string;

  const as = (email: string) => ({ "CF-Access-Authenticated-User-Email": email });
  const owner = as("owner@example.com");
  const editor = as("editor@example.com");
  const viewer = as("viewer@example.com");

  async function send(path: string, init: { method?: string; headers?: Record<string, string>; body?: unknown }) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method: init.method ?? "GET",
        headers: { ...init.headers, ...(init.body ? { "content-type": "application/json" } : {}) },
        body: init.body ? JSON.stringify(init.body) : undefined,
      }),
      env,
    );
    const text = await response.text();
    return { status: response.status, body: text ? (JSON.parse(text) as any) : null };
  }
  const api = (method: string, path: string, body?: unknown, headers: Record<string, string> = editor) =>
    send(path, { method, headers, body });
  const link = (activityId: string, taskId: string, headers: Record<string, string> = editor, project = "prj_a") =>
    api("PUT", `/api/projects/${project}/ai-activity/activities/${activityId}/tasks/${taskId}`, undefined, headers);
  const unlink = (activityId: string, taskId: string, headers: Record<string, string> = editor) =>
    api("DELETE", `/api/projects/prj_a/ai-activity/activities/${activityId}/tasks/${taskId}`, undefined, headers);

  const now = Date.now();
  const at = (minutes: number) => new Date(Math.floor(now / 1000) * 1000 + minutes * 60_000).toISOString();
  async function report(project: string, clientSessionId: string, act: string) {
    const response = await send("/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "projectflare.ai_activity.publish",
          arguments: {
            schemaVersion: 1,
            projectId: project,
            session: { clientSessionId, tool: "claude_code", state: "active", sequence: 1, startedAt: at(-60) },
            activity: {
              clientActivityId: act,
              startedAt: at(-30),
              endedAt: at(-10),
              title: `Work ${act}`,
              summary: "Did it.",
              kind: "implementation",
            },
          },
        },
      },
    });
    if (response.body.result.isError) throw new Error(JSON.stringify(response.body.result));
    const rows = await db.all<{ id: string }>(`SELECT id FROM ai_activities WHERE client_activity_id = '${act}'`);
    return rows[0]!.id;
  }
  const count = async (table: string) =>
    Number((await db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))[0]?.n);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me", undefined, owner)).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a'), ('prj_b', 'ws_demo', 'B', 'b');
      INSERT INTO users (id, email, name) VALUES ('usr_ed', 'editor@example.com', 'Editor'), ('usr_vw', 'viewer@example.com', 'Viewer');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_ed', 'member'), ('ws_demo', 'usr_vw', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES
        ('prj_a', 'usr_ed', 'editor'), ('prj_b', 'usr_ed', 'editor'), ('prj_a', 'usr_vw', 'viewer');
      INSERT INTO tasks (id, project_id, title, status, number) VALUES
        ('tsk_1', 'prj_a', 'Login form', 'todo', 1), ('tsk_2', 'prj_a', 'Session list', 'todo', 2),
        ('tsk_b', 'prj_b', 'Elsewhere', 'todo', 1);
    `);
    for (const project of ["prj_a", "prj_b"]) {
      await api("PUT", `/api/projects/${project}/ai-activity/settings`, { enabled: true }, owner);
    }
    const created = await api("POST", "/api/workspaces/ws_demo/api-tokens", {
      name: "hooks",
      purpose: "ai_activity",
      projectIds: ["prj_a", "prj_b"],
    });
    token = created.body.token;
  });

  it("links an activity to none, one or many tasks, and a task to many activities", async () => {
    const first = await report("prj_a", "cs-1", "a1");
    const second = await report("prj_a", "cs-1", "a2");
    const session = (await db.all<{ id: string }>("SELECT id FROM ai_sessions"))[0]!.id;
    const activities = async () =>
      (await api("GET", `/api/projects/prj_a/ai-activity/sessions/${session}/activities`, undefined, viewer)).body
        .items;
    // Unlinked, an activity is as it was.
    expect((await activities()).map((item: { tasks: unknown[] }) => item.tasks)).toEqual([[], []]);

    expect(await link(first, "tsk_1")).toEqual({ status: 200, body: { linked: true } });
    expect(await link(first, "tsk_2")).toEqual({ status: 200, body: { linked: true } });
    expect(await link(second, "tsk_1")).toEqual({ status: 200, body: { linked: true } });
    // The same link again is the same link.
    expect(await link(first, "tsk_1")).toEqual({ status: 200, body: { linked: false } });
    expect(await count("ai_activity_task_links")).toBe(3);

    const listed = await activities();
    const byId = new Map(listed.map((item: { id: string; tasks: unknown[] }) => [item.id, item.tasks]));
    expect(byId.get(first)).toEqual([
      { id: "tsk_1", number: 1, title: "Login form" },
      { id: "tsk_2", number: 2, title: "Session list" },
    ]);
    expect(byId.get(second)).toEqual([{ id: "tsk_1", number: 1, title: "Login form" }]);

    const onTask = await api("GET", "/api/tasks/tsk_1/ai-activities", undefined, viewer);
    expect(onTask.status).toBe(200);
    expect(onTask.body.items.map((item: { id: string }) => item.id).sort()).toEqual([first, second].sort());
    expect(onTask.body.items[0]).toMatchObject({ summary: "Did it.", session: { tool: "claude_code" } });
    expect(JSON.stringify(onTask.body)).not.toContain("cs-1");

    expect(await unlink(first, "tsk_1")).toEqual({ status: 204, body: null });
    expect(await unlink(first, "tsk_1")).toMatchObject({ status: 404, body: { error: "ai_activity_link_not_found" } });
    expect((await api("GET", "/api/tasks/tsk_1/ai-activities", undefined, viewer)).body.items).toHaveLength(1);
  });

  it("refuses links across projects, and to anyone who does not edit the project", async () => {
    const mine = await report("prj_a", "cs-1", "a1");
    const elsewhere = await report("prj_b", "cs-2", "b1");
    expect(await link(mine, "tsk_b")).toMatchObject({ status: 404, body: { error: "task_not_found" } });
    expect(await link(elsewhere, "tsk_1")).toMatchObject({ status: 404, body: { error: "ai_activity_not_found" } });
    // Through the other project, the activity of this one is out of sight just the same.
    expect(await link(mine, "tsk_b", editor, "prj_b")).toMatchObject({
      status: 404,
      body: { error: "ai_activity_not_found" },
    });
    expect(await link(mine, "tsk_missing")).toMatchObject({ status: 404, body: { error: "task_not_found" } });
    expect(await link(mine, "tsk_1", viewer)).toMatchObject({ status: 403 });
    expect(await count("ai_activity_task_links")).toBe(0);

    await link(mine, "tsk_1");
    expect(await unlink(mine, "tsk_1", viewer)).toMatchObject({ status: 403 });
    // Someone outside the project reads no task's activities.
    await db.exec("DELETE FROM project_members WHERE user_id = 'usr_vw'");
    expect((await api("GET", "/api/tasks/tsk_1/ai-activities", undefined, viewer)).status).toBe(404);
  });

  it("changes nothing of the task, and records nothing in its history", async () => {
    const activity = await report("prj_a", "cs-1", "a1");
    const before = await db.all("SELECT status, version, updated_at, progress FROM tasks WHERE id = 'tsk_1'");
    const events = await count("task_events");
    const tasks = await count("tasks");
    await link(activity, "tsk_1");
    // The session ends: the task stays as it was.
    await send("/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "projectflare.ai_activity.publish",
          arguments: {
            schemaVersion: 1,
            projectId: "prj_a",
            session: { clientSessionId: "cs-1", tool: "claude_code", state: "ended", sequence: 2, startedAt: at(-60) },
          },
        },
      },
    });
    expect(await db.all("SELECT status, version, updated_at, progress FROM tasks WHERE id = 'tsk_1'")).toEqual(before);
    expect(await count("task_events")).toBe(events);
    // No task is made from the activity either.
    expect(await count("tasks")).toBe(tasks);
  });

  it("drops only the links when an activity or a task goes", async () => {
    const kept = await report("prj_a", "cs-1", "a1");
    const gone = await report("prj_a", "cs-2", "a2");
    await link(kept, "tsk_1");
    await link(kept, "tsk_2");
    await link(gone, "tsk_1");
    const goneSession = (
      await db.all<{ id: string }>("SELECT session_id AS id FROM ai_activities WHERE id = '" + gone + "'")
    )[0]!.id;
    await api("DELETE", `/api/projects/prj_a/ai-activity/sessions/${goneSession}`);
    expect(await db.all("SELECT activity_id, task_id FROM ai_activity_task_links ORDER BY task_id")).toEqual([
      { activity_id: kept, task_id: "tsk_1" },
      { activity_id: kept, task_id: "tsk_2" },
    ]);
    // Tasks are not deleted one by one; they go with their project (the sample project's removal).
    await db.exec("DELETE FROM tasks WHERE id = 'tsk_2'");
    expect(await db.all("SELECT task_id FROM ai_activity_task_links")).toEqual([{ task_id: "tsk_1" }]);
    expect(await db.all("SELECT id FROM tasks WHERE id = 'tsk_1'")).toEqual([{ id: "tsk_1" }]);
    expect(await count("ai_activities")).toBe(1);
  });
});
