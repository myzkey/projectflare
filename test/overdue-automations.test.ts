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

  /** A queue that keeps what is sent. */
  function withQueue() {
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
    return sent;
  }

  it("sends each overdue task once per due date, a bounded number a pass, projects taking turns", async () => {
    // Many old ones in one project, and one newer in another: it is still reached in the first pass.
    await overdueTasks("prj_a", 230, "2026-01-01");
    await overdueTasks("prj_b", 1, "2026-01-02");
    const sent = withQueue();
    const limits = { perPass: 150, perProject: 100 };
    await runOverdueAutomations(env, new Date("2026-01-05T00:00:00Z"), { limits });
    expect(sent).toHaveLength(101);
    expect(sent.every((message) => message.type === "automation.evaluate")).toBe(true);
    // Every project's first comes before any project's second.
    expect(sent.slice(0, 2).map((message) => message.taskId)).toEqual(["prj_a_0000", "prj_b_0000"]);
    expect(sent.find((message) => message.taskId === "prj_b_0000")).toMatchObject({
      projectId: "prj_b",
      trigger: { kind: "overdue", dueOn: "2026-01-02" },
    });

    // The next passes go on with those not sent yet, and then send nothing more.
    await runOverdueAutomations(env, new Date("2026-01-05T01:00:00Z"), { limits });
    await runOverdueAutomations(env, new Date("2026-01-05T02:00:00Z"), { limits });
    expect(sent).toHaveLength(231);
    expect(new Set(sent.map((message) => message.taskId)).size).toBe(231);
    await runOverdueAutomations(env, new Date("2026-01-06T00:00:00Z"), { limits });
    expect(sent).toHaveLength(231);
  });

  it("sends a task again when its due date or the task changes, or an overdue rule of its project is saved", async () => {
    await overdueTasks("prj_a", 2, "2026-01-01");
    await overdueTasks("prj_b", 1, "2026-01-01");
    const sent = withQueue();
    await runOverdueAutomations(env, new Date("2026-01-05T00:00:00Z"));
    expect(sent).toHaveLength(3);

    await db.exec("UPDATE tasks SET due_on = '2026-01-02' WHERE id = 'prj_a_0000'");
    await db.exec("UPDATE tasks SET title = 'Changed', updated_at = '2030-01-01 00:00:00' WHERE id = 'prj_a_0001'");
    await runOverdueAutomations(env, new Date("2026-01-05T01:00:00Z"));
    expect(sent.slice(3).map((message) => [message.taskId, message.trigger.dueOn])).toEqual([
      ["prj_a_0001", "2026-01-01"],
      ["prj_a_0000", "2026-01-02"],
    ]);

    await overdueRule("prj_b");
    await runOverdueAutomations(env, new Date("2026-01-05T02:00:00Z"));
    expect(sent.slice(5).map((message) => message.taskId)).toEqual(["prj_b_0000"]);
  });

  it("evaluates overdue tasks inline a bounded number a pass, and each once per due date", async () => {
    await overdueTasks("prj_a", 7, "2026-01-01");
    await overdueTasks("prj_b", 2, "2026-01-03");
    const limits = { perPass: 4, perProject: 3 };
    await runOverdueAutomations(env, new Date("2026-01-05T00:00:00Z"), { limits });
    const urgent = async () => ((await db.all("SELECT id FROM tasks WHERE priority = 'urgent'")) as any[]).length;
    expect(await urgent()).toBe(4);
    for (const hour of [1, 2, 3, 4]) {
      await runOverdueAutomations(env, new Date(`2026-01-05T0${hour}:00:00Z`), { limits });
    }
    expect(await urgent()).toBe(9);
    expect((await db.all("SELECT id FROM automation_runs")) as any[]).toHaveLength(9);
  });

  it("stops evaluating inline once a pass's time budget is used, leaving the rest for the next", async () => {
    await overdueTasks("prj_a", 3, "2026-01-01");
    await runOverdueAutomations(env, new Date("2026-01-05T00:00:00Z"), { budgetMs: 0 });
    expect((await db.all("SELECT id FROM automation_runs")) as any[]).toHaveLength(0);
    await runOverdueAutomations(env, new Date("2026-01-05T01:00:00Z"));
    expect((await db.all("SELECT id FROM automation_runs")) as any[]).toHaveLength(3);
  });
});
