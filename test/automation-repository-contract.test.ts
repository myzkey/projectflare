import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import { type AutomationRule, isOverdueCandidate, overdueInTurns } from "../packages/core/src/domain/automation";
import { createD1AutomationRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/automation-repository";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/** The automation repository keeps the contract of core's ports (`ports/automation`) on every database. */
const now = "2026-01-01T00:00:00.000Z";

describe.each(testDialects)("automation repository on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  const rule = (id: string, extra: Partial<AutomationRule> = {}): AutomationRule => ({
    id,
    project_id: "prj_a",
    name: id,
    enabled: true,
    trigger: { type: "task.overdue" },
    conditions: [],
    actions: [{ type: "set_priority", priority: "high" }],
    cascade: false,
    ...extra,
  });

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    const me = await worker.fetch(
      new Request("http://pf.test/api/me", { headers: { "CF-Access-Authenticated-User-Email": "owner@example.com" } }),
      env,
    );
    if (me.status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug) VALUES
        ('prj_a', 'ws_demo', 'A', 'a'), ('prj_b', 'ws_demo', 'B', 'b'), ('prj_c', 'ws_demo', 'C', 'c');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0), ('done', 'prj_a', 'Done', '#64748b', 2, 1, 0),
        ('gone', 'prj_a', 'Archived', '#64748b', 3, 0, 1),
        ('todo', 'prj_b', 'Todo', '#64748b', 1, 0, 0), ('todo', 'prj_c', 'Todo', '#64748b', 1, 0, 0);
    `);
  });

  it("restores a rule from its snapshot as it was, its last change time included", async () => {
    const repository = createD1AutomationRepository(env);
    await repository.insertRule(rule("r1", { name: "Before" }), null, now);
    const stamp = "SELECT updated_at FROM automation_rules WHERE id = 'r1'";
    const inserted = (await db.get<{ updated_at: string }>(stamp))?.updated_at;
    const snapshot = await repository.snapshotRule("prj_a", "r1");
    expect(snapshot).not.toBeNull();
    expect(await repository.snapshotRule("prj_b", "r1")).toBeNull();
    const later = "2026-03-01T00:00:00.000Z";
    expect(await repository.updateRule(rule("r1", { name: "After", enabled: false }), later)).toBe(true);
    expect((await db.get<{ updated_at: string }>(stamp))?.updated_at).not.toBe(inserted);
    expect(await repository.updateRule(rule("r1", { project_id: "prj_b" }), later)).toBe(false);
    await repository.restoreRule("r1", snapshot!);
    const row = await db.get<{ name: string; enabled: number; updated_at: string }>(
      "SELECT name, enabled, updated_at FROM automation_rules WHERE id = 'r1'",
    );
    expect({ ...row, enabled: Number(row?.enabled) }).toEqual({
      name: "Before",
      enabled: 1,
      updated_at: inserted,
    });
    expect(await repository.countRules("prj_a")).toEqual([{ id: "r1", enabled: true, cascade: false }]);
  });

  it("resets the overdue records of the project's tasks only", async () => {
    await db.exec(`
      INSERT INTO tasks (id, project_id, title, status, due_on, number) VALUES
        ('ta', 'prj_a', 'A', 'todo', '2026-01-01', 1), ('tb', 'prj_b', 'B', 'todo', '2026-01-01', 1);
      INSERT INTO automation_overdue_checks (task_id, due_on, task_updated_at, checked_at) VALUES
        ('ta', '2026-01-01', 'x', 'x'), ('tb', '2026-01-01', 'x', 'x');
    `);
    await createD1AutomationRepository(env).resetOverdueChecks("prj_a");
    const left = await db.all<{ task_id: string }>("SELECT task_id FROM automation_overdue_checks");
    expect(left.map((row) => row.task_id)).toEqual(["tb"]);
  });

  it("lists every stalled run with what the core decides on, and ends only those still stalled", async () => {
    const repository = createD1AutomationRepository(env);
    await repository.insertRule(rule("on"), null, now);
    await repository.insertRule(rule("off", { enabled: false }), null, now);
    await db.exec(`INSERT INTO tasks (id, project_id, title, status, number) VALUES ('t', 'prj_a', 'T', 'todo', 1)`);
    const message =
      '{"type":"automation.evaluate","projectId":"prj_a","taskId":"t","trigger":{"kind":"overdue","dueOn":"d"}}';
    const run = (id: string, ruleId: string, startedAt: string, lease: string | null, json: string | null) =>
      `('${id}', '${ruleId}', 'prj_a', 't', 'k_${id}', 'running', 2, '${startedAt}', ${lease ? `'${lease}'` : "NULL"}, ${json === null ? "NULL" : `'${json}'`})`;
    await db.exec(`INSERT INTO automation_runs
      (id, rule_id, project_id, task_id, trigger_key, status, attempts, started_at, lease_expires_at, message_json) VALUES
      ${[
        run("b", "on", "2026-01-02T00:00:00.000Z", "2026-01-02T00:20:00.000Z", message),
        run("a", "off", "2026-01-01T00:00:00.000Z", null, "not json"),
        run("c", "on", "2026-01-03T00:00:00.000Z", null, null),
        run("held", "on", "2026-01-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z", message),
      ].join(", ")}`);
    const later = "2026-02-01T00:00:00.000Z";
    expect(await repository.listStalledRuns(later)).toEqual([
      { id: "a", ruleId: "off", ruleEnabled: false, attempts: 2, message: "unreadable" },
      { id: "b", ruleId: "on", ruleEnabled: true, attempts: 2, message: JSON.parse(message) },
      { id: "c", ruleId: "on", ruleEnabled: true, attempts: 2, message: null },
    ]);
    await repository.finishStalledRuns(["a", "held"], "failed", "why", later);
    const rows = await db.all<{ id: string; status: string; error: string | null; lease_expires_at: string | null }>(
      "SELECT id, status, error, lease_expires_at FROM automation_runs ORDER BY id",
    );
    expect(rows.map((row) => [row.id, row.status, row.error])).toEqual([
      ["a", "failed", "why"],
      ["b", "running", null],
      ["c", "running", null],
      ["held", "running", null],
    ]);
  });

  it("lists the overdue tasks the core criteria take, in their order", async () => {
    const repository = createD1AutomationRepository(env);
    await repository.insertRule(rule("a_rule"), null, now);
    await repository.insertRule(rule("b_rule", { project_id: "prj_b" }), null, now);
    // prj_c has a rule that is off: none of its tasks are taken.
    await repository.insertRule(rule("c_rule", { project_id: "prj_c", enabled: false }), null, now);
    const tasks: [string, string, string, string | null][] = [
      ["a1", "prj_a", "todo", "2026-01-01"],
      ["a2", "prj_a", "todo", "2026-01-01"],
      ["a3", "prj_a", "todo", "2026-01-03"],
      ["a4", "prj_a", "todo", "2026-01-02"],
      ["a_done", "prj_a", "done", "2026-01-01"],
      ["a_archived", "prj_a", "gone", "2026-01-01"],
      // Its status was deleted: open, as on the board.
      ["a_deleted", "prj_a", "deleted_status", "2026-01-02"],
      ["a_today", "prj_a", "todo", "2026-01-05"],
      ["a_none", "prj_a", "todo", null],
      ["a_sent", "prj_a", "todo", "2026-01-01"],
      ["a_changed", "prj_a", "todo", "2026-01-01"],
      ["b1", "prj_b", "todo", "2026-01-04"],
      ["c1", "prj_c", "todo", "2026-01-01"],
    ];
    await db.exec(
      `INSERT INTO tasks (id, project_id, title, status, due_on, number, updated_at) VALUES ${tasks
        .map(
          ([id, project, status, due], index) =>
            `('${id}', '${project}', '${id}', '${status}', ${due ? `'${due}'` : "NULL"}, ${index + 1}, '2026-01-01 00:00:00')`,
        )
        .join(", ")}`,
    );
    await db.exec(`INSERT INTO automation_overdue_checks (task_id, due_on, task_updated_at, checked_at) VALUES
      ('a_sent', '2026-01-01', '2026-01-01 00:00:00', 'x'), ('a_changed', '2026-01-01', '2025-12-31 00:00:00', 'x')`);

    const today = "2026-01-05";
    const statuses: Record<string, { is_done: boolean; is_archived: boolean } | undefined> = {
      todo: { is_done: false, is_archived: false },
      done: { is_done: true, is_archived: false },
      gone: { is_done: false, is_archived: true },
    };
    const checks: Record<string, { due_on: string; task_updated_at: string }> = {
      a_sent: { due_on: "2026-01-01", task_updated_at: "2026-01-01 00:00:00" },
      a_changed: { due_on: "2026-01-01", task_updated_at: "2025-12-31 00:00:00" },
    };
    const candidates = tasks
      .filter(([, project]) => project !== "prj_c")
      .filter(([id, , status, due]) =>
        isOverdueCandidate(
          { due_on: due, updated_at: "2026-01-01 00:00:00", status: statuses[status] ?? null },
          checks[id] ?? null,
          today,
        ),
      )
      .map(([id, project_id, , due]) => ({ id, project_id, due_on: due!, updated_at: "2026-01-01 00:00:00" }));

    for (const limits of [
      { perPass: 100, perProject: 20 },
      { perPass: 100, perProject: 2 },
      { perPass: 3, perProject: 20 },
    ]) {
      const listed = await repository.listOverdueTasks({ today, ...limits });
      expect(listed.map((task) => task.id)).toEqual(overdueInTurns(candidates, limits).map((task) => task.id));
    }
    expect((await repository.listOverdueTasks({ today, perPass: 100, perProject: 20 })).map((t) => t.id)).toEqual([
      "a1",
      "b1",
      "a2",
      "a_changed",
      "a4",
      "a_deleted",
      "a3",
    ]);
  });
});
