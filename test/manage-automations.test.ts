import { describe, expect, it } from "vitest";
import {
  deleteOldAutomationBudgetsUseCase,
  resumeStalledAutomationsUseCase,
  retryAutomationRunUseCase,
  runOverdueAutomationsUseCase,
  saveAutomationRule,
} from "../packages/core/src/application/usecases/manage-automations";
import {
  type AutomationRule,
  automationRuleLimits,
  type CountedRule,
  deadStalledRunEnd,
  isOverdueCandidate,
  type OverdueTask,
  overdueInTurns,
  stalledRunErrors,
  stalledRunLimits,
} from "../packages/core/src/domain/automation";
import type {
  AutomationDispatch,
  AutomationRuleSnapshot,
  AutomationRuleStore,
  StalledAutomationRun,
  StoredAutomationRun,
} from "../packages/core/src/ports/automation";
import type { AutomationQueueMessage } from "../packages/core/src/ports/queue";

const rule = (id: string, extra: Partial<AutomationRule> = {}): AutomationRule => ({
  id,
  project_id: "prj",
  name: id,
  enabled: true,
  trigger: { type: "task.created" },
  conditions: [],
  actions: [{ type: "set_priority", priority: "high" }],
  cascade: false,
  ...extra,
});

/** Rules in memory; `concurrent` rules appear between the check before a write and the count after it. */
function memoryRules(saved: CountedRule[], concurrent: CountedRule[] = []) {
  let rows = [...saved];
  const calls: string[] = [];
  let counts = 0;
  const store: AutomationRuleStore = {
    listRules: async () => [],
    countRules: async () => {
      counts += 1;
      if (counts === 2) rows = [...rows, ...concurrent];
      return rows.map((row) => ({ ...row }));
    },
    snapshotRule: async (_projectId, ruleId) => {
      const found = rows.find((row) => row.id === ruleId);
      return found ? ({ ...found } as unknown as AutomationRuleSnapshot) : null;
    },
    insertRule: async (added) => {
      calls.push(`insert ${added.id}`);
      rows.push({ id: added.id, enabled: added.enabled, cascade: added.cascade });
    },
    updateRule: async (changed) => {
      calls.push(`update ${changed.id}`);
      const index = rows.findIndex((row) => row.id === changed.id);
      if (index < 0) return false;
      rows[index] = { id: changed.id, enabled: changed.enabled, cascade: changed.cascade };
      return true;
    },
    restoreRule: async (ruleId, snapshot) => {
      calls.push(`restore ${ruleId}`);
      rows = rows.map((row) => (row.id === ruleId ? (snapshot as unknown as CountedRule) : row));
    },
    deleteRule: async (_projectId, ruleId) => {
      calls.push(`delete ${ruleId}`);
      rows = rows.filter((row) => row.id !== ruleId);
      return true;
    },
    resetOverdueChecks: async (projectId) => void calls.push(`reset ${projectId}`),
  };
  return { store, calls, rows: () => rows };
}

const enabledRules = (count: number, prefix = "r"): CountedRule[] =>
  Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index}`, enabled: true, cascade: false }));

describe("saveAutomationRule", () => {
  it("refuses before writing a rule past the enabled limit", async () => {
    const memory = memoryRules(enabledRules(automationRuleLimits.enabledRules));
    await expect(
      saveAutomationRule(rule("new"), null, true, memory.store, "2026-01-01T00:00:00.000Z"),
    ).rejects.toMatchObject({
      code: "automation_limit_reached",
      details: { limit: "enabledRules" },
    });
    expect(memory.calls).toEqual([]);
  });

  it("undoes a new rule that concurrent saves pushed past the limit", async () => {
    const memory = memoryRules(enabledRules(automationRuleLimits.enabledRules - 1), enabledRules(1, "concurrent"));
    await expect(
      saveAutomationRule(rule("new"), null, true, memory.store, "2026-01-01T00:00:00.000Z"),
    ).rejects.toMatchObject({
      code: "automation_limit_reached",
    });
    expect(memory.calls).toEqual(["insert new", "delete new"]);
  });

  it("restores an edited rule that concurrent saves pushed past the limit", async () => {
    const off = { id: "edit", enabled: false, cascade: false };
    const memory = memoryRules([...enabledRules(automationRuleLimits.enabledRules - 1), off], enabledRules(1, "c"));
    await expect(
      saveAutomationRule(rule("edit"), null, false, memory.store, "2026-01-01T00:00:00.000Z"),
    ).rejects.toMatchObject({
      code: "automation_limit_reached",
    });
    expect(memory.calls).toEqual(["update edit", "restore edit"]);
    expect(memory.rows().find((row) => row.id === "edit")).toEqual(off);
  });

  it("answers false for a rule the project does not have, writing nothing", async () => {
    const memory = memoryRules([]);
    expect(await saveAutomationRule(rule("missing"), null, false, memory.store, "2026-01-01T00:00:00.000Z")).toBe(
      false,
    );
    expect(memory.calls).toEqual([]);
  });

  it("has overdue tasks checked again only when an overdue rule is saved on", async () => {
    const overdue = { trigger: { type: "task.overdue" as const } };
    const on = memoryRules([]);
    expect(await saveAutomationRule(rule("a", overdue), "usr", true, on.store, "2026-01-01T00:00:00.000Z")).toBe(true);
    expect(on.calls).toEqual(["insert a", "reset prj"]);
    const off = memoryRules([]);
    await saveAutomationRule(
      rule("b", { ...overdue, enabled: false }),
      "usr",
      true,
      off.store,
      "2026-01-01T00:00:00.000Z",
    );
    const other = memoryRules([]);
    await saveAutomationRule(rule("c"), "usr", true, other.store, "2026-01-01T00:00:00.000Z");
    expect([...off.calls, ...other.calls]).toEqual(["insert b", "insert c"]);
  });
});

const message = (dueOn: string): AutomationQueueMessage => ({
  type: "automation.evaluate",
  projectId: "prj",
  taskId: "tsk",
  trigger: { kind: "overdue", dueOn },
});

function recordingDispatch(kind: "queue" | "inline", timeFor = Number.POSITIVE_INFINITY) {
  const sent: AutomationQueueMessage[][] = [];
  const evaluated: AutomationQueueMessage[] = [];
  let asked = 0;
  const dispatch: AutomationDispatch =
    kind === "queue"
      ? {
          kind,
          batchSize: 2,
          send: async (one) => void sent.push([one]),
          sendBatch: async (many) => void sent.push(many),
        }
      : { kind, hasTime: () => asked++ < timeFor, evaluate: async (one) => void evaluated.push(one) };
  return { dispatch, sent, evaluated };
}

describe("stalled runs", () => {
  it("decides how a run that can never go on ends, in order", () => {
    const base = { ruleEnabled: true, attempts: 1, messageUnreadable: false };
    expect(deadStalledRunEnd(base)).toBeNull();
    expect(deadStalledRunEnd({ ...base, ruleEnabled: null })).toBeNull();
    expect(deadStalledRunEnd({ ...base, ruleEnabled: false, attempts: 99, messageUnreadable: true })).toEqual({
      status: "skipped",
      error: stalledRunErrors.ruleDisabled,
    });
    expect(deadStalledRunEnd({ ...base, attempts: stalledRunLimits.attempts, messageUnreadable: true })).toEqual({
      status: "failed",
      error: "automation_run_stalled: its worker stopped 10 times; retry it from Recent runs",
    });
    expect(deadStalledRunEnd({ ...base, messageUnreadable: true })).toEqual({
      status: "failed",
      error: "automation_run_unreadable: its saved message cannot be read",
    });
  });

  it("ends the dead runs, then sends the others again for their rule, at most a page", async () => {
    const run = (id: string, extra: Partial<StalledAutomationRun> = {}): StalledAutomationRun => ({
      id,
      ruleId: "rule",
      ruleEnabled: true,
      attempts: 1,
      message: message(id),
      ...extra,
    });
    const live = Array.from({ length: stalledRunLimits.perPass + 2 }, (_, index) => run(`live${index}`));
    const stalled = [
      run("off", { ruleEnabled: false }),
      run("tired", { attempts: stalledRunLimits.attempts }),
      run("garbled", { message: "unreadable" }),
      run("silent", { message: null }),
      run("gone", { ruleEnabled: null }),
      ...live,
    ];
    const finished: { ids: string[]; status: string; error: string }[] = [];
    const { dispatch, sent } = recordingDispatch("queue");
    await resumeStalledAutomationsUseCase(
      { now: "2026-01-01T00:00:00.000Z" },
      {
        runs: {
          listStalledRuns: async () => stalled,
          finishStalledRuns: async (ids, status, error) => void finished.push({ ids, status, error }),
        },
        dispatch,
      },
    );
    expect(finished).toEqual([
      { ids: ["off"], status: "skipped", error: stalledRunErrors.ruleDisabled },
      { ids: ["tired"], status: "failed", error: stalledRunErrors.tooManyStops(stalledRunLimits.attempts) },
      { ids: ["garbled"], status: "failed", error: stalledRunErrors.unreadable },
    ]);
    expect(sent).toHaveLength(stalledRunLimits.perPass);
    expect(sent[0]).toEqual([{ ...message("live0"), ruleId: "rule" }]);
  });

  it("stops evaluating inline once the step has no time left", async () => {
    const { dispatch, evaluated } = recordingDispatch("inline", 1);
    const stalled = ["a", "b"].map((id) => ({
      id,
      ruleId: "rule",
      ruleEnabled: true,
      attempts: 1,
      message: message(id),
    }));
    await resumeStalledAutomationsUseCase(
      { now: "2026-01-01T00:00:00.000Z" },
      { runs: { listStalledRuns: async () => stalled, finishStalledRuns: async () => undefined }, dispatch },
    );
    expect(evaluated.map((one) => one.trigger)).toEqual([{ kind: "overdue", dueOn: "a" }]);
  });
});

describe("overdue scan", () => {
  const task = (id: string, project_id: string, due_on: string): OverdueTask => ({
    id,
    project_id,
    due_on,
    updated_at: "2026-01-01 00:00:00",
  });

  it("takes candidates by the criteria", () => {
    const open = { due_on: "2026-01-04", updated_at: "u1", status: { is_done: false, is_archived: false } };
    expect(isOverdueCandidate(open, null, "2026-01-05")).toBe(true);
    expect(isOverdueCandidate({ ...open, due_on: "2026-01-05" }, null, "2026-01-05")).toBe(false);
    expect(isOverdueCandidate({ ...open, due_on: null }, null, "2026-01-05")).toBe(false);
    expect(isOverdueCandidate({ ...open, status: { is_done: true, is_archived: false } }, null, "2026-01-05")).toBe(
      false,
    );
    expect(isOverdueCandidate({ ...open, status: { is_done: false, is_archived: true } }, null, "2026-01-05")).toBe(
      false,
    );
    // A status that is no longer defined: the task is open.
    expect(isOverdueCandidate({ ...open, status: null }, null, "2026-01-05")).toBe(true);
    const sent = { due_on: "2026-01-04", task_updated_at: "u1" };
    expect(isOverdueCandidate(open, sent, "2026-01-05")).toBe(false);
    expect(isOverdueCandidate({ ...open, updated_at: "u2" }, sent, "2026-01-05")).toBe(true);
    expect(isOverdueCandidate({ ...open, due_on: "2026-01-03" }, sent, "2026-01-05")).toBe(true);
  });

  it("lets projects take turns within the limits", () => {
    const tasks = [
      task("a3", "a", "2026-01-03"),
      task("a1", "a", "2026-01-01"),
      task("a2", "a", "2026-01-01"),
      task("b1", "b", "2026-01-04"),
      task("c1", "c", "2026-01-02"),
    ];
    expect(overdueInTurns(tasks, { perPass: 10, perProject: 2 }).map((one) => one.id)).toEqual([
      "a1",
      "c1",
      "b1",
      "a2",
    ]);
    expect(overdueInTurns(tasks, { perPass: 2, perProject: 5 }).map((one) => one.id)).toEqual(["a1", "c1"]);
  });

  function memoryScan(tasks: OverdueTask[]) {
    const log: string[] = [];
    let scan: unknown;
    return {
      log,
      scan: () => scan,
      overdue: {
        listOverdueTasks: async (asked: unknown) => {
          scan = asked;
          return tasks;
        },
        markOverdueChecked: async (marked: OverdueTask[]) => void log.push(`mark ${marked.map((one) => one.id)}`),
      },
    };
  }

  it("records each queued batch once it is sent, with the queue's limits", async () => {
    const memory = memoryScan([
      task("1", "a", "2026-01-01"),
      task("2", "a", "2026-01-01"),
      task("3", "b", "2026-01-02"),
    ]);
    const { dispatch, sent } = recordingDispatch("queue");
    const logged = {
      ...dispatch,
      sendBatch: async (many: AutomationQueueMessage[]) => {
        memory.log.push(`send ${many.map((one) => one.taskId)}`);
        sent.push(many);
      },
    };
    await runOverdueAutomationsUseCase(
      { now: new Date("2026-01-05T10:00:00Z") },
      { overdue: memory.overdue, dispatch: logged, clock: { now: () => "now" } },
    );
    expect(memory.scan()).toEqual({ today: "2026-01-05", perPass: 5000, perProject: 1000 });
    expect(memory.log).toEqual(["send 1,2", "mark 1,2", "send 3", "mark 3"]);
    expect(sent[1]).toEqual([
      { type: "automation.evaluate", projectId: "b", taskId: "3", trigger: { kind: "overdue", dueOn: "2026-01-02" } },
    ]);
  });

  it("records an inline task before it runs, and stops when the step has no time left", async () => {
    const memory = memoryScan([task("1", "a", "2026-01-01"), task("2", "a", "2026-01-01")]);
    const { dispatch, evaluated } = recordingDispatch("inline", 1);
    const logged = {
      ...dispatch,
      evaluate: async (one: AutomationQueueMessage) => {
        memory.log.push(`run ${one.taskId}`);
        evaluated.push(one);
      },
    } as AutomationDispatch;
    await runOverdueAutomationsUseCase(
      { now: new Date("2026-01-05T10:00:00Z") },
      { overdue: memory.overdue, dispatch: logged, clock: { now: () => "now" } },
    );
    expect(memory.scan()).toEqual({ today: "2026-01-05", perPass: 100, perProject: 20 });
    expect(memory.log).toEqual(["mark 1", "run 1"]);
  });
});

describe("retrying a run", () => {
  const stored: StoredAutomationRun = { id: "run", ruleId: "rule", status: "failed", message: message("x") };
  const retry = (run: StoredAutomationRun | null, enabled = ["rule"], kind: "queue" | "inline" = "queue") => {
    const recording = recordingDispatch(kind);
    let reads = 0;
    const result = retryAutomationRunUseCase(
      { projectId: "prj", runId: "run" },
      {
        runs: { findRun: async () => (reads++ === 0 ? run : run && { ...run, status: "succeeded" }) },
        rules: { listRules: async () => enabled.map((id) => rule(id)) },
        dispatch: recording.dispatch,
      },
    );
    return { result, ...recording };
  };

  it("refuses what cannot be retried, with the same errors as before", async () => {
    await expect(retry(null).result).rejects.toMatchObject({ code: "automation_run_not_found", status: 404 });
    await expect(retry({ ...stored, status: "succeeded" }).result).rejects.toMatchObject({
      code: "automation_run_not_failed",
      status: 409,
    });
    await expect(retry({ ...stored, message: null }).result).rejects.toMatchObject({
      code: "automation_run_not_retryable",
      status: 409,
    });
    await expect(retry(stored, []).result).rejects.toMatchObject({ code: "automation_rule_disabled", status: 409 });
  });

  it("queues the run for its rule, or runs it inline and reads its status back", async () => {
    const queued = retry(stored);
    expect(await queued.result).toEqual({ queued: true, status: "failed" });
    expect(queued.sent).toEqual([[{ ...message("x"), ruleId: "rule" }]]);
    const inline = retry(stored, ["rule"], "inline");
    expect(await inline.result).toEqual({ queued: false, status: "succeeded" });
    expect(inline.evaluated).toEqual([{ ...message("x"), ruleId: "rule" }]);
  });
});

describe("old budgets", () => {
  it("deletes budgets older than the retention", async () => {
    const before: Date[] = [];
    await deleteOldAutomationBudgetsUseCase(
      { now: new Date("2030-01-09T00:00:00.000Z") },
      { deleteBudgetsBefore: async (date) => void before.push(date) },
    );
    expect(before.map((date) => date.toISOString())).toEqual(["2030-01-02T00:00:00.000Z"]);
  });
});
