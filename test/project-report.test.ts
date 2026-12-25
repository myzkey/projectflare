import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

// A week in Japan (UTC+9): Monday 2026-12-21 00:00 to Monday 2026-12-28 00:00, local time.
const from = "2026-12-20T15:00:00.000Z";
const to = "2026-12-27T15:00:00.000Z";

describe.each(testDialects)("project report on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function api(path: string, email = "owner@example.com") {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, { headers: { "CF-Access-Authenticated-User-Email": email } }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  const event = (id: string, task: string, old: string, next: string, at: string) =>
    `('${id}', '${task}', 'prj_a', 'status', '"${old}"', '"${next}"', 'op_${id}', '${at}')`;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a');
    INSERT INTO users (id, email, name) VALUES ('usr_v', 'viewer@example.com', 'Viewer');
    INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_v', 'member');
    INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_a', 'usr_v', 'viewer');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0),
      ('doing', 'prj_a', 'Doing', '#64748b', 2, 0, 0),
      ('done', 'prj_a', 'Done', '#64748b', 3, 1, 0),
      ('gone', 'prj_a', 'Archived', '#64748b', 4, 0, 1);
    INSERT INTO tasks (id, project_id, title, status, due_on, created_at, updated_at) VALUES
      -- One minute before the week, local time: not new in it.
      ('tsk_before', 'prj_a', 'Made Sunday night', 'done', NULL, '2026-12-20T14:59:00.000Z', '2026-12-20T14:59:00.000Z'),
      -- The week's first minute: new.
      ('tsk_new', 'prj_a', 'Made Monday', 'todo', '2026-12-24', '2026-12-20T15:00:00.000Z', '2026-12-20T15:00:00.000Z'),
      -- Completed in the week (the last minute of Sunday, local time).
      ('tsk_done', 'prj_a', 'Ship it', 'done', '2026-12-22', '2026-12-01T00:00:00.000Z', '2026-12-27T14:59:00.000Z'),
      -- Completed in the week, then reopened in it: not completed.
      ('tsk_reopened', 'prj_a', 'Back again', 'doing', '2027-01-02', '2026-12-01T00:00:00.000Z', '2026-12-24T00:00:00.000Z'),
      -- Completed after the week: open at its end, and overdue then.
      ('tsk_late', 'prj_a', 'Late one', 'done', '2026-12-26', '2026-12-01T00:00:00.000Z', '2026-12-28T00:00:00.000Z'),
      ('tsk_archived', 'prj_a', 'Shelved', 'gone', '2026-12-01', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'),
      -- Made after the week: not in it at all.
      ('tsk_after', 'prj_a', 'Made later', 'todo', '2026-12-25', '2026-12-29T00:00:00.000Z', '2026-12-29T00:00:00.000Z');
    INSERT INTO task_events (id, task_id, project_id, field, old_value_json, new_value_json, operation_id, occurred_at) VALUES
      ${event("e1", "tsk_before", "todo", "done", "2026-12-20T14:59:30.000Z")},
      ${event("e2", "tsk_done", "todo", "doing", "2026-12-22T00:00:00.000Z")},
      ${event("e3", "tsk_done", "doing", "done", "2026-12-27T14:59:00.000Z")},
      ${event("e4", "tsk_reopened", "todo", "done", "2026-12-23T00:00:00.000Z")},
      ${event("e5", "tsk_reopened", "done", "doing", "2026-12-24T00:00:00.000Z")},
      ${event("e6", "tsk_late", "todo", "doing", "2026-12-21T00:00:00.000Z")},
      ${event("e7", "tsk_late", "doing", "done", "2026-12-27T15:00:00.000Z")};
  `);
  });

  it("counts what was new, completed and moved in the period by its exact bounds", async () => {
    const { status, body } = await api(`/api/projects/prj_a/report?from=${from}&to=${to}`);
    expect(status).toBe(200);
    expect(body.created.map((task: any) => task.id)).toEqual(["tsk_new"]);
    expect(body.completed.map((task: any) => [task.id, task.completedAt])).toEqual([
      ["tsk_done", "2026-12-27T14:59:00.000Z"],
    ]);
    expect(body.transitions).toEqual([
      { status: "doing", count: 3 },
      { status: "done", count: 2 },
    ]);
    // Open at the end of the week with a due date, by due date: tsk_late was still in progress then.
    expect(body.openWithDueDate.map((task: any) => [task.id, task.status])).toEqual([
      ["tsk_new", "todo"],
      ["tsk_late", "doing"],
      ["tsk_reopened", "doing"],
    ]);
    expect(body.flow).toMatchObject({ completedCount: 1, reworkCount: 1 });
    expect(body.flow.medianLeadTimeHours).toBeCloseTo(
      (Date.parse("2026-12-27T14:59:00Z") - Date.parse("2026-12-01T00:00:00Z")) / 3_600_000,
    );
  });

  it("lets viewers read it, refuses a bad or too long period, and leaves /metrics as it was", async () => {
    expect((await api(`/api/projects/prj_a/report?from=${from}&to=${to}`, "viewer@example.com")).status).toBe(200);
    for (const query of [
      `from=${to}&to=${from}`,
      "from=soon&to=later",
      "from=2025-01-01T00:00:00Z&to=2026-12-31T00:00:00Z",
      `from=${from}`,
    ]) {
      const response = await api(`/api/projects/prj_a/report?${query}`);
      expect(response, query).toMatchObject({ status: 400, body: { error: "report_period_invalid" } });
    }
    expect((await api("/api/projects/prj_a/metrics?days=30")).status).toBe(200);
  });
});
