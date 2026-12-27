/**
 * Automation rules and runs outside one evaluation: saving a rule within its limits, ending or sending again the
 * runs that stalled, the overdue scan, retrying a failed run and dropping old budgets. The rules themselves are
 * evaluated by `evaluateAutomationsUseCase`.
 */
import {
  type AutomationRule,
  automationBudgetsExpireBefore,
  automationRuleLimitError,
  type AutomationTriggerInput,
  deadStalledRunEnd,
  type OverdueTask,
  overdueScanFor,
  overdueTaskCriteria,
  stalledRunLimits,
} from "../../domain/automation";
import { ApplicationError } from "../../domain/errors";
import { listLimit } from "../../domain/values";
import type {
  AutomationBudgetStore,
  AutomationDispatch,
  AutomationRuleStore,
  AutomationRunRecords,
  OverdueTaskScan,
  StalledAutomationRuns,
} from "../../ports/automation";
import type { AutomationQueueMessage } from "../../ports/queue";

/** A project's latest automation runs, newest first: 50 unless `limit` asks for 1 to 200. */
export function listAutomationRunsUseCase(
  input: { projectId: string; limit: unknown },
  runs: Pick<AutomationRunRecords, "listRuns">,
) {
  return runs.listRuns(input.projectId, listLimit(input.limit));
}

/**
 * Stores a rule within the project's limits (`automationRuleLimits`, docs/limits.md): every way a rule is saved
 * comes here. Checked before the write, and counted again after it: if concurrent saves passed together, this one is
 * undone and refused (at worst both are). False when the rule to edit is not in the project. `now` (the caller's
 * clock time) is written as the rule's change time.
 *
 * An overdue rule saved on (new, turned on, or changed) has the project's overdue tasks checked again.
 */
export async function saveAutomationRule(
  rule: AutomationRule,
  userId: string | null,
  isNew: boolean,
  rules: AutomationRuleStore,
  now: string,
): Promise<boolean> {
  const before = await rules.countRules(rule.project_id);
  const refused = automationRuleLimitError(rule, before);
  if (refused) throw refused;
  const previous = isNew ? null : await rules.snapshotRule(rule.project_id, rule.id);
  if (!isNew && !previous) return false;
  if (isNew) await rules.insertRule(rule, userId, now);
  else if (!(await rules.updateRule(rule, now))) return false;
  // The rule as it was before this save: only concurrent saves are counted against it now.
  const was = before.find((other) => other.id === rule.id);
  const after = (await rules.countRules(rule.project_id)).filter((other) => other.id !== rule.id);
  const raced = automationRuleLimitError(rule, was ? [...after, was] : after);
  if (raced) {
    if (isNew) await rules.deleteRule(rule.project_id, rule.id);
    else if (previous) await rules.restoreRule(rule.id, previous);
    throw raced;
  }
  if (rule.enabled && rule.trigger.type === overdueTaskCriteria.trigger) {
    await rules.resetOverdueChecks(rule.project_id);
  }
  return true;
}

/**
 * Cron: ends the stalled runs (running, lease run out) that can never go on (`deadStalledRunEnd`), so they cannot
 * fill the page, then sends again the messages of the others whose rule is on, oldest first, for their rule only
 * (at most `stalledRunLimits.perPass`; without a queue, while the step has time).
 */
export async function resumeStalledAutomationsUseCase(
  input: { now: string },
  ports: { runs: StalledAutomationRuns; dispatch: AutomationDispatch },
): Promise<void> {
  const stalled = await ports.runs.listStalledRuns(input.now);
  const ended = new Map<string, { status: "failed" | "skipped"; error: string; ids: string[] }>();
  const resumable: AutomationQueueMessage[] = [];
  for (const run of stalled) {
    const end = deadStalledRunEnd({ ...run, messageUnreadable: run.message === "unreadable" });
    if (end) {
      const key = `${end.status}\n${end.error}`;
      const group = ended.get(key) ?? { ...end, ids: [] };
      group.ids.push(run.id);
      ended.set(key, group);
    } else if (run.ruleEnabled === true && run.message && run.message !== "unreadable") {
      resumable.push({ ...run.message, ruleId: run.ruleId });
    }
  }
  for (const group of ended.values()) {
    await ports.runs.finishStalledRuns(group.ids, group.status, group.error, input.now);
  }
  for (const message of resumable.slice(0, stalledRunLimits.perPass)) {
    if (ports.dispatch.kind === "queue") await ports.dispatch.send(message);
    else {
      if (!ports.dispatch.hasTime()) return;
      await ports.dispatch.evaluate(message);
    }
  }
}

/** The message that evaluates the overdue rules for one task. */
export function overdueMessage(task: OverdueTask): AutomationQueueMessage {
  return {
    type: "automation.evaluate",
    projectId: task.project_id,
    taskId: task.id,
    trigger: { kind: "overdue", dueOn: task.due_on } satisfies AutomationTriggerInput,
  };
}

/**
 * Cron: evaluates overdue rules for the tasks `overdueTaskCriteria` takes. Each task is sent once per due date (and
 * again only if it changes, or an overdue rule of its project is saved): its record says so. Queued, a batch is
 * recorded once it is sent; inline, a task is recorded before it runs, so a pass stopped during it leaves the run
 * stalled and stalled-run recovery goes on with it.
 */
export async function runOverdueAutomationsUseCase(
  input: { now: Date; limits?: { perPass: number; perProject: number } },
  ports: { overdue: OverdueTaskScan; dispatch: AutomationDispatch; clock: { now(): string } },
): Promise<void> {
  const { dispatch } = ports;
  const scan = overdueScanFor(input.now, dispatch.kind === "queue", input.limits);
  const tasks = await ports.overdue.listOverdueTasks(scan);
  if (dispatch.kind === "queue") {
    for (let start = 0; start < tasks.length; start += dispatch.batchSize) {
      const batch = tasks.slice(start, start + dispatch.batchSize);
      await dispatch.sendBatch(batch.map(overdueMessage));
      await ports.overdue.markOverdueChecked(batch, ports.clock.now());
    }
    return;
  }
  for (const task of tasks) {
    if (!dispatch.hasTime()) return;
    await ports.overdue.markOverdueChecked([task], ports.clock.now());
    await dispatch.evaluate(overdueMessage(task));
  }
}

/**
 * Runs a failed run again, from its saved message, for its rule only (the actions that finished are skipped by the
 * evaluation). Only a failed run with a saved message, whose rule is on, may be retried. Queued: the answer has the
 * status it had; inline: its status read back after it ran.
 */
export async function retryAutomationRunUseCase(
  input: { projectId: string; runId: string },
  ports: {
    runs: Pick<AutomationRunRecords, "findRun">;
    rules: Pick<AutomationRuleStore, "listRules">;
    dispatch: AutomationDispatch;
  },
): Promise<{ queued: boolean; status: string }> {
  const run = await ports.runs.findRun(input.projectId, input.runId);
  if (!run) throw new ApplicationError("automation_run_not_found", 404);
  if (run.status !== "failed") throw new ApplicationError("automation_run_not_failed", 409);
  // A run from before messages were saved cannot be started again.
  if (!run.message) throw new ApplicationError("automation_run_not_retryable", 409);
  const rule = (await ports.rules.listRules(input.projectId, true)).find((candidate) => candidate.id === run.ruleId);
  if (!rule) throw new ApplicationError("automation_rule_disabled", 409);
  const message: AutomationQueueMessage = { ...run.message, ruleId: run.ruleId };
  if (ports.dispatch.kind === "queue") {
    await ports.dispatch.send(message);
    return { queued: true, status: run.status };
  }
  // Failed again: the run records it, and the answer says so.
  await ports.dispatch.evaluate(message);
  return { queued: false, status: (await ports.runs.findRun(input.projectId, input.runId))?.status ?? run.status };
}

/** Cron: deletes the automation budgets of chains that ended long ago (docs/limits.md). */
export async function deleteOldAutomationBudgetsUseCase(input: { now: Date }, budgets: AutomationBudgetStore) {
  await budgets.deleteBudgetsBefore(automationBudgetsExpireBefore(input.now));
}
