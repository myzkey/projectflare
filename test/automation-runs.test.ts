import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../packages/cloudflare/src";
import {
  evaluateQueuedAutomations,
  resumeStalledAutomations,
  stalledRunLimits,
} from "../packages/cloudflare/src/presentation/automation/automation-runner";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe.each(testDialects)("automation runs on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  /** Webhook calls, with the answer each got: fail while `webhookFails` says so. */
  let hooks: { url: string; key: string | null; body: any }[];
  let webhookFails: (url: string) => boolean;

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

  const rule = async (body: Record<string, unknown>) => {
    const created = await api("POST", "/api/projects/prj_a/automations", body);
    if (created.status !== 201) throw new Error(JSON.stringify(created.body));
    return created.body;
  };
  const runs = () => db.all("SELECT * FROM automation_runs ORDER BY started_at, id") as Promise<any[]>;
  const priorityEvents = async () =>
    ((await db.all("SELECT * FROM task_events WHERE task_id = 'tsk_a' AND field = 'priority'")) as any[]).length;
  const notifications = async () =>
    ((await db.all("SELECT * FROM notifications WHERE source = 'automation'")) as any[]).length;

  /** The message that a change of tsk_a to `status` sends, as the queue would deliver it (again). */
  async function statusMessage(status: string) {
    await api("PATCH", "/api/tasks/tsk_a", { status });
    const rows = (await db.all(
      "SELECT * FROM task_events WHERE task_id = 'tsk_a' AND field = 'status' AND source <> 'automation' ORDER BY occurred_at",
    )) as any[];
    const last = rows.at(-1);
    return {
      type: "automation.evaluate" as const,
      projectId: "prj_a",
      taskId: "tsk_a",
      trigger: {
        kind: "events" as const,
        events: [
          { ...last, old_value: JSON.parse(last.old_value_json), new_value: JSON.parse(last.new_value_json) },
        ] as any,
      },
    };
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    hooks = [];
    webhookFails = () => false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        hooks.push({
          url,
          key: new Headers(init.headers).get("idempotency-key"),
          body: JSON.parse(String(init.body)),
        });
        return new Response(null, { status: webhookFails(url) ? 503 : 200 });
      }),
    );
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0),
      ('doing', 'prj_a', 'Doing', '#64748b', 2, 0, 0),
      ('done', 'prj_a', 'Done', '#64748b', 3, 1, 0);
    INSERT INTO tasks (id, project_id, title, status) VALUES ('tsk_a', 'prj_a', 'Write the spec', 'todo');
  `);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not run again the actions that finished, and goes on with the rest even if the conditions no longer hold", async () => {
    await rule({
      name: "Escalate",
      trigger: { type: "task.status_changed", to: "doing" },
      conditions: [{ field: "priority", op: "eq", value: "medium" }],
      actions: [
        { type: "set_priority", priority: "urgent" },
        { type: "notify", title: "Escalated", body: "{{task.title}}" },
        { type: "webhook", url: "https://hooks.example.com/a" },
      ],
    });
    webhookFails = () => true;
    const message = await statusMessage("doing");
    // The change ran the rule once (inline, as no queue is bound); the queue delivers it twice more.
    await expect(evaluateQueuedAutomations(env, message)).rejects.toThrow("webhook answered 503");
    await expect(evaluateQueuedAutomations(env, message)).rejects.toThrow("webhook answered 503");
    expect(await priorityEvents()).toBe(1);
    expect(await notifications()).toBe(1);
    expect((await runs())[0]).toMatchObject({ status: "failed", attempts: 3 });

    // The priority is urgent now, so the condition fails; the webhook is still sent, with the same key every time.
    webhookFails = () => false;
    await evaluateQueuedAutomations(env, message);
    expect((await runs())[0]).toMatchObject({ status: "succeeded", attempts: 4 });
    const runId = (await runs())[0].id;
    expect(hooks).toHaveLength(4);
    expect(new Set(hooks.map((hook) => hook.key))).toEqual(new Set([`${runId}:2`]));
    // The webhook sends the task as the rule's earlier actions left it.
    expect(hooks.at(-1)?.body.task.priority).toBe("urgent");
    expect(await priorityEvents()).toBe(1);
    expect(await notifications()).toBe(1);

    // Finished: a further delivery does nothing.
    await evaluateQueuedAutomations(env, message);
    expect(hooks).toHaveLength(4);
  });

  it("gives each webhook of a rule its own key", async () => {
    await rule({
      name: "Two hooks",
      trigger: { type: "task.status_changed", to: "doing" },
      actions: [
        { type: "webhook", url: "https://hooks.example.com/a" },
        { type: "webhook", url: "https://hooks.example.com/b" },
      ],
    });
    webhookFails = (url) => url.endsWith("/b");
    const message = await statusMessage("doing");
    webhookFails = () => false;
    await evaluateQueuedAutomations(env, message);
    const runId = (await runs())[0].id;
    expect(hooks.map((hook) => [hook.url.slice(-1), hook.key])).toEqual([
      ["a", `${runId}:0`],
      ["b", `${runId}:1`],
      ["b", `${runId}:1`],
    ]);
  });

  it("resumes a run whose worker stopped once its lease runs out, and not before", async () => {
    await rule({
      name: "Escalate",
      trigger: { type: "task.status_changed", to: "doing" },
      actions: [
        { type: "set_priority", priority: "urgent" },
        { type: "webhook", url: "https://hooks.example.com/a" },
      ],
    });
    webhookFails = () => true;
    const message = await statusMessage("doing");
    webhookFails = () => false;
    // As if the worker stopped during the webhook: running, under a lease.
    const runId = (await runs())[0].id;
    const later = new Date(Date.now() + 60_000).toISOString();
    await db.exec(`UPDATE automation_runs SET status = 'running', lease_expires_at = '${later}' WHERE id = '${runId}'`);

    // Held: neither a redelivery nor the cron runs it.
    await evaluateQueuedAutomations(env, message);
    await resumeStalledAutomations(env);
    expect(hooks).toHaveLength(1);

    // The lease ran out: the cron sends it again, and it finishes without setting the priority twice.
    await db.exec(`UPDATE automation_runs SET lease_expires_at = '2026-01-01T00:00:00.000Z' WHERE id = '${runId}'`);
    await resumeStalledAutomations(env);
    expect(hooks).toHaveLength(2);
    expect((await runs())[0]).toMatchObject({ status: "succeeded", attempts: 2, lease_expires_at: null });
    expect(await priorityEvents()).toBe(1);
    await resumeStalledAutomations(env);
    expect(hooks).toHaveLength(2);
  });

  it("does not let an attempt that was taken over write its result", async () => {
    await rule({
      name: "Hook",
      trigger: { type: "task.status_changed", to: "doing" },
      actions: [{ type: "webhook", url: "https://hooks.example.com/a" }],
    });
    webhookFails = () => true;
    const message = await statusMessage("doing");
    const runId = (await runs())[0].id;
    // While attempt 1 is (as if) still out, its lease runs out and a redelivery takes the run over.
    await db.exec(
      `UPDATE automation_runs SET status = 'running', lease_expires_at = '2026-01-01T00:00:00.000Z' WHERE id = '${runId}'`,
    );
    webhookFails = () => false;
    await evaluateQueuedAutomations(env, message);
    expect((await runs())[0]).toMatchObject({ status: "succeeded", attempts: 2 });
    const { createD1AutomationRepository } =
      await import("../packages/cloudflare/src/infrastructure/database/repositories/automation-repository");
    await createD1AutomationRepository(env).finishRun(runId, 1, "failed", "late", new Date().toISOString());
    expect((await runs())[0]).toMatchObject({ status: "succeeded", error: null });
  });

  it("evaluates each rule against the task as the rules before it left it", async () => {
    const first = await rule({
      name: "First: escalate",
      trigger: { type: "task.status_changed", to: "doing" },
      actions: [{ type: "set_priority", priority: "urgent" }],
    });
    // Rules made in the same second would be ordered by id.
    await db.exec(`UPDATE automation_rules SET created_at = '2026-01-01 00:00:00' WHERE id = '${first.id}'`);
    await rule({
      name: "Then: only medium ones",
      trigger: { type: "task.status_changed", to: "doing" },
      conditions: [{ field: "priority", op: "eq", value: "medium" }],
      actions: [{ type: "notify", title: "Medium", body: "x" }],
    });
    await statusMessage("doing");
    expect(await notifications()).toBe(0);
    expect((await runs()).map((run) => run.status)).toEqual(["succeeded"]);
  });

  describe("stalled runs that cannot go on", () => {
    /** A run of tsk_a for `ruleId`, left running by a worker that stopped long ago. */
    async function stalledRun(ruleId: string, id: string, startedAt = "2026-01-01T00:00:00.000Z", attempts = 1) {
      const message = JSON.stringify({
        type: "automation.evaluate",
        projectId: "prj_a",
        taskId: "tsk_a",
        trigger: { kind: "overdue", dueOn: id },
      });
      await db.exec(`INSERT INTO automation_runs
        (id, rule_id, project_id, task_id, trigger_key, status, attempts, started_at, lease_expires_at, actions_json, message_json)
        VALUES ('${id}', '${ruleId}', 'prj_a', 'tsk_a', 'overdue:tsk_a:${id}', 'running', ${attempts}, '${startedAt}',
          '2026-01-01T00:20:00.000Z', '[{"type":"webhook","url":"https://hooks.example.com/a"}]', '${message}')`);
    }
    const statusOf = async (id: string) =>
      (await db.get<{ status: string; error: string | null }>(
        `SELECT status, error FROM automation_runs WHERE id = '${id}'`,
      ))!;
    const hookRule = () =>
      rule({
        name: "Hook",
        trigger: { type: "task.overdue" },
        actions: [{ type: "webhook", url: "https://hooks.example.com/a" }],
      });

    it("ends the runs of a rule turned off, and they do not hold up the others", async () => {
      const off = await hookRule();
      const on = await hookRule();
      // More dead runs than one pass takes, all older than the run that can go on.
      for (let index = 0; index < stalledRunLimits.perPass + 5; index += 1) {
        await stalledRun(off.id, `dead${String(index).padStart(3, "0")}`);
      }
      await stalledRun(on.id, "live", "2026-01-02T00:00:00.000Z");
      const turnedOff = await api("PATCH", `/api/projects/prj_a/automations/${off.id}`, {
        name: "Hook",
        trigger: { type: "task.overdue" },
        actions: [{ type: "webhook", url: "https://hooks.example.com/a" }],
        enabled: false,
      });
      expect(turnedOff.status).toBe(200);

      await resumeStalledAutomations(env);
      expect(await statusOf("live")).toMatchObject({ status: "succeeded" });
      expect(await statusOf("dead000")).toMatchObject({
        status: "skipped",
        error: expect.stringContaining("automation_rule_disabled"),
      });
      const stillRunning = await db.all("SELECT id FROM automation_runs WHERE status = 'running'");
      expect(stillRunning).toEqual([]);
      expect(hooks).toHaveLength(1);
    });

    it("ends a stalled run sent again for a rule that was turned off meanwhile, or whose task is gone", async () => {
      const hook = await hookRule();
      await stalledRun(hook.id, "a");
      await stalledRun(hook.id, "b");
      await db.exec(`UPDATE automation_rules SET enabled = 0 WHERE id = '${hook.id}'`);
      // As if the cron had sent it before the rule was turned off.
      const message = (dueOn: string) => ({
        type: "automation.evaluate" as const,
        projectId: "prj_a",
        taskId: "tsk_a",
        trigger: { kind: "overdue" as const, dueOn },
        ruleId: hook.id,
      });
      await evaluateQueuedAutomations(env, message("a"));
      expect(await statusOf("a")).toMatchObject({ status: "skipped" });

      // Turned on again, but the task was moved to another project meanwhile.
      await db.exec(`UPDATE automation_rules SET enabled = 1 WHERE id = '${hook.id}'`);
      await db.exec(`
        INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_other', 'ws_demo', 'Other', 'other');
        INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
          ('todo', 'prj_other', 'Todo', '#64748b', 1, 0, 0);
        UPDATE tasks SET project_id = 'prj_other' WHERE id = 'tsk_a';
      `);
      await evaluateQueuedAutomations(env, message("b"));
      expect(await statusOf("b")).toMatchObject({
        status: "skipped",
        error: expect.stringContaining("automation_task_gone"),
      });
      expect(hooks).toHaveLength(0);
    });

    it("ends as failed a run whose worker stopped too many times", async () => {
      const hook = await hookRule();
      await stalledRun(hook.id, "tired", undefined, stalledRunLimits.attempts);
      await resumeStalledAutomations(env);
      expect(await statusOf("tired")).toMatchObject({
        status: "failed",
        error: expect.stringContaining("automation_run_stalled"),
      });
      expect(hooks).toHaveLength(0);
    });
  });
});
