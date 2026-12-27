import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import { runOverdueAutomations } from "../packages/cloudflare/src/presentation/automation/automation-runner";
import { createD1TaskRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/** D1 binds at most 100 parameters to a statement (the test D1 does too): lists past that still work. */
describe.each(testDialects)("lists past 100 parameters on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function api(email: string, path: string, init: { method?: string; body?: unknown } = {}) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method: init.method ?? "GET",
        headers: { "CF-Access-Authenticated-User-Email": email, "content-type": "application/json" },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  const range = (count: number) => Array.from({ length: count }, (_, index) => String(index).padStart(3, "0"));

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("owner@example.com", "/api/me")).status !== 200) throw new Error("sign-in failed");
  });

  it("notifies all 50 people a comment mentions, once each", async () => {
    const people = range(50);
    await db.exec(`
    INSERT INTO users (id, email, name) VALUES ${people.map((n) => `('usr_${n}', 'p${n}@example.com', 'p${n}')`).join(", ")};
    INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ${people.map((n) => `('ws_demo', 'usr_${n}', 'member')`).join(", ")};
    INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('prj_a', 'ws_demo', 'Alpha', 'alpha', 'AL');
    INSERT INTO project_members (project_id, user_id, role) VALUES ${people.map((n) => `('prj_a', 'usr_${n}', 'editor')`).join(", ")};
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0);
    INSERT INTO tasks (id, project_id, title, status, number) VALUES ('tsk_a', 'prj_a', 'Hero copy', 'todo', 1);
  `);
    const posted = await api("owner@example.com", "/api/tasks/tsk_a/comments", {
      method: "POST",
      body: { body: people.map((n) => `@p${n}`).join(" ") },
    });
    expect(posted.status).toBe(201);
    const rows = (await db.all("SELECT user_id FROM inbox_notifications WHERE kind = 'mentioned'")) as any[];
    expect(new Set(rows.map((row) => row.user_id))).toEqual(new Set(people.map((n) => `usr_${n}`)));
    expect(rows).toHaveLength(50);
  });

  it("serves my tasks, the sidebar's figures, the inbox and the overdue scan across 150 projects", async () => {
    const projects = range(150);
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ${projects.map((n) => `('prj_${n}', 'ws_demo', 'P${n}', 'p${n}', 'P${n}')`).join(", ")};
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES ${projects.map((n) => `('todo', 'prj_${n}', 'Todo', '#64748b', 1, 0, 0)`).join(", ")};
    INSERT INTO tasks (id, project_id, title, status, number, due_on) VALUES ${projects.map((n) => `('tsk_${n}', 'prj_${n}', 'T${n}', 'todo', 1, '2026-01-01')`).join(", ")};
    INSERT INTO automation_rules (id, project_id, name, enabled, trigger_json, conditions_json, actions_json, cascades) VALUES
      ('rule_last', 'prj_149', 'Overdue', 1, '{"type":"task.overdue"}', '[]', '[{"type":"set_priority","priority":"urgent"}]', 0);
  `);
    const tasks = await api("owner@example.com", "/api/workspaces/ws_demo/tasks?assignee=any&limit=500");
    expect(tasks.status).toBe(200);
    expect(JSON.stringify(tasks.body)).toContain("tsk_149");
    const figures = await api("owner@example.com", "/api/workspaces/ws_demo/task-figures");
    expect(figures.status).toBe(200);
    expect(figures.body.map((figure: any) => figure.projectId)).toEqual(
      expect.arrayContaining(projects.map((n) => `prj_${n}`)),
    );
    expect((await api("owner@example.com", "/api/workspaces/ws_demo/inbox")).status).toBe(200);
    expect((await api("owner@example.com", "/api/workspaces/ws_demo/inbox/unread-count")).status).toBe(200);

    const found = await createD1TaskRepository(env).findByIds(projects.map((n) => `tsk_${n}`));
    expect(found).toHaveLength(150);
    expect(found.find((task) => task.id === "tsk_149")?.projectId).toBe("prj_149");

    await runOverdueAutomations(env, new Date("2026-01-05T00:00:00Z"));
    expect(((await db.get("SELECT priority FROM tasks WHERE id = 'tsk_149'")) as any).priority).toBe("urgent");
  });
});
