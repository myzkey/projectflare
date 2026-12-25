import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import { runOverdueAutomations } from "../packages/cloudflare/src/presentation/automation/automation-runner";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe.each(testDialects)("overdue automations on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function api(method: string, path: string, body?: unknown) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: {
          "CF-Access-Authenticated-User-Email": "owner@example.com",
          ...(body ? { "content-type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  async function overdueRule(projectId: string) {
    const created = await api("POST", `/api/projects/${projectId}/automations`, {
      name: "Escalate overdue",
      trigger: { type: "task.overdue" },
      actions: [{ type: "set_priority", priority: "urgent" }],
    });
    if (created.status !== 201) throw new Error(JSON.stringify(created.body));
  }

  /** `count` open tasks of the project, all due on `dueOn`. */
  async function overdueTasks(projectId: string, count: number, dueOn: string) {
    const rows = Array.from(
      { length: count },
      (_, index) =>
        `('${projectId}_${String(index).padStart(4, "0")}', '${projectId}', 'Task ${index}', 'todo', '${dueOn}', ${index + 1})`,
    );
    await db.exec(`INSERT INTO tasks (id, project_id, title, status, due_on, number) VALUES ${rows.join(", ")};`);
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a'), ('prj_b', 'ws_demo', 'B', 'b');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0), ('todo', 'prj_b', 'Todo', '#64748b', 1, 0, 0);
  `);
    await overdueRule("prj_a");
    await overdueRule("prj_b");
  });

  it("sends every overdue task past the first page, going on in a scan message past a pass's limit", async () => {
    // Many old ones in one project, and one newer in another: it is still reached.
    await overdueTasks("prj_a", 1001, "2026-01-01");
    await overdueTasks("prj_b", 1, "2026-01-02");
    const sent: any[] = [];
    env = {
      ...env,
      PROJECTFLARE_QUEUE: {
        send: async (body: unknown) => void sent.push(body),
        sendBatch: async (batch: { body: unknown }[]) => {
          if (batch.length > 100) throw new Error("too many in one batch");
          sent.push(...batch.map((message) => message.body));
        },
      } as never,
    };
    const limits = { pageSize: 500, perPass: 1000 };
    await runOverdueAutomations(env, new Date("2026-01-05T00:00:00Z"), null, limits);
    const scans = sent.filter((message) => message.type === "automation.overdue_scan");
    expect(scans).toEqual([{ type: "automation.overdue_scan", today: "2026-01-05", after: expect.any(Object) }]);
    expect(sent).toHaveLength(1001);

    // The scan message goes on from there.
    await runOverdueAutomations(env, new Date("2026-01-05T00:10:00Z"), scans[0], limits);
    const evaluated = sent.filter((message) => message.type === "automation.evaluate");
    const taskIds = new Set(evaluated.map((message) => message.taskId));
    expect(evaluated).toHaveLength(1002);
    expect(taskIds.size).toBe(1002);
    expect(taskIds.has("prj_b_0000")).toBe(true);
    expect(evaluated.find((message) => message.taskId === "prj_b_0000")).toMatchObject({
      projectId: "prj_b",
      trigger: { kind: "overdue", dueOn: "2026-01-02" },
    });
  });

  it("evaluates every overdue task inline, page after page, and each once per due date", async () => {
    await overdueTasks("prj_a", 7, "2026-01-01");
    await overdueTasks("prj_b", 2, "2026-01-03");
    const limits = { pageSize: 3, perPass: 3 };
    await runOverdueAutomations(env, new Date("2026-01-05T00:00:00Z"), null, limits);
    const urgent = (await db.all("SELECT id FROM tasks WHERE priority = 'urgent'")) as any[];
    expect(urgent).toHaveLength(9);
    await runOverdueAutomations(env, new Date("2026-01-05T01:00:00Z"), null, limits);
    expect((await db.all("SELECT id FROM automation_runs")) as any[]).toHaveLength(9);
  });
});
