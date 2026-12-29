import { beforeEach, describe, expect, it } from "vitest";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createApi, signIn } from "./support/api";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

// Every REST list that takes `?limit=`: the use case reads it with listLimit (docs/architecture.md, "Lists and pages").
const lists = [
  "/api/tasks/tsk_a/history",
  "/api/tasks/tsk_a/timeline",
  "/api/tasks/tsk_a/comments",
  "/api/projects/prj_a/notifications",
  "/api/projects/prj_a/webhook-events",
  "/api/projects/prj_a/automation-runs",
  "/api/projects/prj_a/export/rows?kind=tasks",
  "/api/workspaces/ws_demo/audit-logs",
  "/api/workspaces/ws_demo/inbox",
  "/api/workspaces/ws_demo/tasks",
];

describe.each(testDialects)("REST list limits on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  const api = createApi(() => env);
  const get = (path: string) => api("GET", path);
  const withLimit = (path: string, limit: string) => `${path}${path.includes("?") ? "&" : "?"}limit=${limit}`;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await signIn(env);
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug, key, last_task_number) VALUES ('prj_a', 'ws_demo', 'A', 'a', 'A', 3);
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0);
      INSERT INTO tasks (id, project_id, title, status, number) VALUES
        ('tsk_a', 'prj_a', 'A', 'todo', 1), ('tsk_b', 'prj_a', 'B', 'todo', 2), ('tsk_c', 'prj_a', 'C', 'todo', 3);
    `);
  });

  it.each(lists)("%s answers without a limit, and with one that is not a whole number", async (path) => {
    expect((await get(path)).status).toBe(200);
    for (const limit of ["2.5", "0", "abc", "-1", "100000"]) {
      expect({ limit, status: (await get(withLimit(path, limit))).status }).toEqual({ limit, status: 200 });
    }
  });

  it("cuts a fractional limit to a whole number", async () => {
    const rows = await get(withLimit("/api/projects/prj_a/export/rows?kind=tasks", "2.5"));
    expect(rows.body.rows).toHaveLength(2);
  });
});
