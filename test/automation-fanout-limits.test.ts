import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../packages/cloudflare/src";
import { automationBudget, automationRuleLimits, type AutomationRule } from "../packages/core/src/domain/automation";
import { deleteOldAutomationBudgets } from "../packages/cloudflare/src/presentation/automation/automation-runner";
import { saveAutomationRule } from "../packages/core/src/application/usecases/manage-automations";
import { createD1AutomationRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/automation-repository";
import { createD1AutomationRuleRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-history-repository";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/** docs/limits.md "Automation limits": rules a project may have, and the work one change may cause through them. */
describe.each(testDialects)("automation fan-out limits on %s", (dialect) => {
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

  const dueRule = (index: number, extra: Record<string, unknown> = {}) => ({
    name: `Due ${index}`,
    trigger: { type: "task.field_changed", field: "due_on" },
    actions: [{ type: "set_due", inDays: index + 1 }],
    ...extra,
  });
  const count = async (sql: string, ...params: unknown[]) => Number((await db.get<{ n: number }>(sql, ...params))?.n);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    // Webhooks are not used here; nothing must leave the test.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 200 })),
    );
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0);
  `);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("when rules are saved", () => {
    it("refuses a rule turned on past the enabled limit, but takes rules that are off and edits of counted ones", async () => {
      const { enabledRules } = automationRuleLimits;
      const ids: string[] = [];
      for (let index = 0; index < enabledRules; index += 1) {
        const created = await api("POST", "/api/projects/prj_a/automations", dueRule(index));
        expect(created.status).toBe(201);
        ids.push(created.body.id);
      }
      const over = await api("POST", "/api/projects/prj_a/automations", dueRule(99));
      expect(over).toMatchObject({
        status: 409,
        body: { error: "automation_limit_reached", limit: "enabledRules", max: enabledRules },
      });
      const off = await api("POST", "/api/projects/prj_a/automations", dueRule(98, { enabled: false }));
      expect(off.status).toBe(201);
      // Turning the one that is off on would pass the limit.
      const turnOn = await api("PATCH", `/api/projects/prj_a/automations/${off.body.id}`, dueRule(98));
      expect(turnOn.body).toMatchObject({ error: "automation_limit_reached", limit: "enabledRules" });
      // A rule already counted can still be changed.
      const edited = await api("PATCH", `/api/projects/prj_a/automations/${ids[0]}`, dueRule(0, { name: "Renamed" }));
      expect(edited).toMatchObject({ status: 200, body: { name: "Renamed" } });
      expect(await count("SELECT COUNT(*) AS n FROM automation_rules WHERE enabled = 1")).toBe(enabledRules);
    });

    it("refuses a cascading rule past the cascading limit", async () => {
      const { cascadingRules } = automationRuleLimits;
      for (let index = 0; index < cascadingRules; index += 1) {
        expect((await api("POST", "/api/projects/prj_a/automations", dueRule(index, { cascade: true }))).status).toBe(
          201,
        );
      }
      const over = await api("POST", "/api/projects/prj_a/automations", dueRule(50, { cascade: true }));
      expect(over).toMatchObject({
        status: 409,
        body: { error: "automation_limit_reached", limit: "cascadingRules", max: cascadingRules },
      });
      // Without cascade it is only counted as enabled.
      expect((await api("POST", "/api/projects/prj_a/automations", dueRule(50))).status).toBe(201);
    });

    it("checks the limits wherever a rule is stored, whatever called it", async () => {
      const rules = createD1AutomationRuleRepository(env);
      const repository = {
        saveRule: (rule: AutomationRule, userId: null, isNew: boolean, now: string) =>
          saveAutomationRule(rule, userId, isNew, rules, now),
      };
      const rule = (index: number, extra: Partial<AutomationRule> = {}): AutomationRule => ({
        id: `rule_direct_${index}`,
        project_id: "prj_a",
        name: `Direct ${index}`,
        enabled: true,
        trigger: { type: "task.field_changed", field: "due_on" },
        conditions: [],
        actions: [{ type: "set_due", inDays: 1 }],
        cascade: false,
        ...extra,
      });
      const tooMany = Array.from({ length: automationRuleLimits.actionsPerRule + 1 }, () => ({
        type: "set_due" as const,
        inDays: 1,
      }));
      await expect(
        repository.saveRule(rule(0, { actions: tooMany }), null, true, "2026-01-01T00:00:00.000Z"),
      ).rejects.toMatchObject({
        code: "automation_limit_reached",
        details: { limit: "actionsPerRule" },
      });
      for (let index = 0; index < automationRuleLimits.enabledRules; index += 1) {
        await repository.saveRule(rule(index), null, true, "2026-01-01T00:00:00.000Z");
      }
      await expect(repository.saveRule(rule(999), null, true, "2026-01-01T00:00:00.000Z")).rejects.toMatchObject({
        code: "automation_limit_reached",
        details: { limit: "enabledRules" },
      });
      expect(await count("SELECT COUNT(*) AS n FROM automation_rules")).toBe(automationRuleLimits.enabledRules);
    });
  });

  describe("when rules run", () => {
    it("bounds the reviewer's bulk change: up to 100 tasks, 20 rules (5 cascading) of 10 actions each", async () => {
      // The whole bulk change on D1; on PostgreSQL (PGlite runs each statement far slower) 10 of its tasks, which
      // checks the same SQL and the same bound per task.
      const taskCount = dialect === "d1" ? 100 : 10;
      const tasks = Array.from({ length: taskCount }, (_, index) => `tsk_${String(index).padStart(3, "0")}`);
      await db.exec(
        `INSERT INTO tasks (id, project_id, title, status) VALUES ${tasks
          .map((id) => `('${id}', 'prj_a', 'Task ${id}', 'todo')`)
          .join(", ")};`,
      );
      for (let index = 0; index < 20; index += 1) {
        const created = await api("POST", "/api/projects/prj_a/automations", {
          name: `Fan out ${index}`,
          trigger: { type: "task.field_changed", field: "due_on" },
          // The cascading ones first: they make the most of every step.
          cascade: index < 5,
          actions: Array.from({ length: 10 }, (_, action) => ({ type: "set_due", inDays: index * 10 + action + 1 })),
        });
        expect(created.status).toBe(201);
      }

      const bulk = await api("PATCH", "/api/projects/prj_a/tasks", { taskIds: tasks, patch: { dueOn: "2030-01-01" } });
      expect(bulk.status).toBe(200);

      // Without a budget this is about 620,000 task updates; with it, at most 50 a task.
      const updates = await count(
        "SELECT COUNT(DISTINCT operation_id) AS n FROM task_events WHERE source = 'automation' AND project_id = 'prj_a'",
      );
      const actionsRun = await count("SELECT COUNT(*) AS n FROM automation_action_runs");
      expect(updates).toBeGreaterThan(0);
      expect(updates).toBeLessThanOrEqual(tasks.length * automationBudget.perChange);
      expect(actionsRun).toBeLessThanOrEqual(tasks.length * automationBudget.perChange);
      for (const task of tasks) {
        expect(
          await count("SELECT COUNT(*) AS n FROM task_events WHERE source = 'automation' AND task_id = ?", task),
        ).toBeLessThanOrEqual(automationBudget.perChange);
      }
      // The operation's budget holds what every task's change took, and never more than its own max.
      const budgets = await db.all<{ budget_key: string; used: number; stopped_at: string | null }>(
        "SELECT budget_key, used, stopped_at FROM automation_budgets",
      );
      const operation = budgets.filter((budget) => budget.budget_key.startsWith("operation:"));
      expect(operation).toHaveLength(1);
      expect(Number(operation[0].used)).toBe(actionsRun);
      expect(Number(operation[0].used)).toBeLessThanOrEqual(automationBudget.perOperation);
      // Every task's chain stopped, and said so.
      const changes = budgets.filter((budget) => budget.budget_key.startsWith("change:"));
      expect(changes).toHaveLength(tasks.length);
      expect(changes.every((budget) => budget.stopped_at !== null)).toBe(true);
      const skipped = await db.all<{ task_id: string; error: string }>(
        "SELECT task_id, error FROM automation_runs WHERE status = 'skipped'",
      );
      expect(new Set(skipped.map((run) => run.task_id))).toEqual(new Set(tasks));
      expect(skipped[0].error).toContain("automation_budget_exceeded");
      // Nothing is left half done.
      expect(await count("SELECT COUNT(*) AS n FROM automation_runs WHERE status = 'running'")).toBe(0);
    }, 300_000);

    it("lets a change that fits its budget run every rule, as before", async () => {
      await db.exec("INSERT INTO tasks (id, project_id, title, status) VALUES ('tsk_a', 'prj_a', 'One', 'todo');");
      await api("POST", "/api/projects/prj_a/automations", {
        name: "Bump",
        trigger: { type: "task.field_changed", field: "due_on" },
        actions: [{ type: "set_priority", priority: "high" }],
      });
      await api("POST", "/api/projects/prj_a/automations", {
        name: "Escalate",
        trigger: { type: "task.field_changed", field: "priority" },
        cascade: true,
        actions: [
          { type: "set_status", status: "todo" },
          { type: "notify", title: "Escalated", body: "{{task.title}}" },
        ],
      });
      expect((await api("PATCH", "/api/tasks/tsk_a", { dueOn: "2030-01-01" })).status).toBe(200);
      const runs = await db.all<{ status: string }>("SELECT status FROM automation_runs");
      expect(runs.map((run) => run.status).sort()).toEqual(["succeeded", "succeeded"]);
      const budget = await db.get<{ used: number; stopped_at: string | null }>(
        "SELECT used, stopped_at FROM automation_budgets WHERE budget_key LIKE 'change:%'",
      );
      expect({ used: Number(budget?.used), stopped_at: budget?.stopped_at }).toEqual({ used: 3, stopped_at: null });
    });

    it("counts all budgets or none, and stops at the first one used up", async () => {
      const repository = createD1AutomationRepository(env);
      const now = "2030-01-01T00:00:00.000Z";
      const budgets = (task: string) => [
        { key: `change:op_1:${task}`, max: 50 },
        { key: "operation:op_1", max: 70 },
      ];
      const reserve = (task: string, amount: number) =>
        repository.reserveBudget({ projectId: "prj_a", budgets: budgets(task), amount, now });
      expect(await reserve("tsk_1", 40)).toBeNull();
      // Over the change's budget: nothing is taken from the operation's.
      expect(await reserve("tsk_1", 20)).toEqual({ key: "change:op_1:tsk_1", max: 50 });
      expect(await repository.budgetSpent(["change:op_1:tsk_1"])).toBe(true);
      expect(await repository.budgetSpent(["change:op_1:tsk_2", "operation:op_1"])).toBe(false);
      // Over the operation's: the change's count is given back.
      expect(await reserve("tsk_2", 40)).toEqual({ key: "operation:op_1", max: 70 });
      const used = await db.all<{ budget_key: string; used: number }>(
        "SELECT budget_key, used FROM automation_budgets ORDER BY budget_key",
      );
      expect(used.map((row) => [row.budget_key, Number(row.used)])).toEqual([
        ["change:op_1:tsk_1", 40],
        ["change:op_1:tsk_2", 0],
        ["operation:op_1", 40],
      ]);
      expect(await repository.budgetSpent(["change:op_1:tsk_3", "operation:op_1"])).toBe(true);

      await deleteOldAutomationBudgets(env, new Date("2030-01-07T00:00:00.000Z"));
      expect(await count("SELECT COUNT(*) AS n FROM automation_budgets")).toBe(3);
      await deleteOldAutomationBudgets(env, new Date("2030-01-09T00:00:00.000Z"));
      expect(await count("SELECT COUNT(*) AS n FROM automation_budgets")).toBe(0);
    });
  });
});
