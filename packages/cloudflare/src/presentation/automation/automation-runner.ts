/**
 * Starts automation runs: for a queue message, a retry of a failed run, stalled runs and overdue tasks (the cron).
 * The rules themselves are evaluated in core (`evaluateAutomationsUseCase`), with the ports from `task-flow`.
 *
 * Delivery: a Queue message per change when the queue is bound (retried on failure), inline otherwise.
 */
import { evaluateAutomationsUseCase } from "@projectflare/core/application/usecases/run-automations";
import type { AutomationTriggerInput } from "@projectflare/core/domain/automation";
import { ApplicationError } from "@projectflare/core/domain/errors";
import type { AutomationQueueMessage } from "@projectflare/core/ports/queue";
import { createD1AutomationRepository } from "../../infrastructure/database/repositories/automation-repository";
import type { Env } from "../../infrastructure/cloudflare/env";
import { hasDatabase } from "../../infrastructure/database/database";
import { automationPorts } from "./task-flow";

/** Evaluates the rules for one trigger. Throws if an action failed, so the queue retries the message. */
export async function evaluateAutomations(env: Env, message: AutomationQueueMessage) {
  await evaluateAutomationsUseCase(message, automationPorts(env));
}

/**
 * Runs a failed run again, from its saved message, for its rule only: the actions that finished are skipped
 * (records per action, idempotency keys). Queued when the queue is bound; inline otherwise, its result read back.
 */
export async function retryAutomationRun(env: Env, projectId: string, runId: string) {
  const automations = createD1AutomationRepository(env);
  const run = await automations.findRun(projectId, runId);
  if (!run) throw new ApplicationError("automation_run_not_found", 404);
  if (run.status !== "failed") throw new ApplicationError("automation_run_not_failed", 409);
  // A run from before messages were saved cannot be started again.
  if (!run.message) throw new ApplicationError("automation_run_not_retryable", 409);
  const rule = (await automations.listRules(projectId, true)).find((candidate) => candidate.id === run.ruleId);
  if (!rule) throw new ApplicationError("automation_rule_disabled", 409);
  const message: AutomationQueueMessage = { ...run.message, ruleId: run.ruleId };
  if (env.PROJECTFLARE_QUEUE) {
    await env.PROJECTFLARE_QUEUE.send(message);
    return { queued: true, status: run.status };
  }
  // Failed again: the run records it, and the answer says so.
  await evaluateAutomations(env, message).catch((error: unknown) => console.error(error));
  return { queued: false, status: (await automations.findRun(projectId, runId))?.status ?? run.status };
}

/**
 * Stalled-run recovery: the most runs one cron pass sends again, and how many times a run's worker may stop before
 * the run is ended as failed (it can still be retried from Recent runs).
 */
export const stalledRunLimits = { perPass: 50, attempts: 10 };

/**
 * How long, without a queue, one cron step that evaluates rules inline (stalled runs, overdue tasks) keeps starting
 * new evaluations: past it, the rest waits for the next pass and the cron goes on.
 */
export const inlineCronBudgetMs = 3 * 60 * 1000;

/**
 * Cron: sends again the messages of runs whose worker stopped (running, lease run out), for their rule only. Runs
 * that can never go on (rule turned off, stopped too often) are ended first, so they cannot fill the page.
 */
export async function resumeStalledAutomations(env: Env, now = new Date(), budgetMs = inlineCronBudgetMs) {
  if (!hasDatabase(env)) return;
  const automations = createD1AutomationRepository(env);
  await automations.finishDeadStalledRuns(now.toISOString(), stalledRunLimits.attempts);
  const deadline = Date.now() + budgetMs;
  for (const message of await automations.listStalledRuns(now.toISOString(), stalledRunLimits.perPass)) {
    if (env.PROJECTFLARE_QUEUE) await env.PROJECTFLARE_QUEUE.send(message);
    else {
      if (Date.now() >= deadline) return;
      await evaluateAutomations(env, message).catch((error: unknown) => console.error(error));
    }
  }
}

/** How long an automation budget is kept: only while its chain runs, with room for the queue's retries. */
const automationBudgetDays = 7;

/** Cron: deletes the automation budgets of chains that ended long ago (docs/limits.md). */
export async function deleteOldAutomationBudgets(env: Env, now = new Date()) {
  if (!hasDatabase(env)) return;
  await createD1AutomationRepository(env).deleteBudgetsBefore(
    new Date(now.getTime() - automationBudgetDays * 24 * 60 * 60 * 1000),
  );
}

/**
 * The most overdue tasks one cron pass sends (with a queue) or evaluates (without one, inline), in all and per
 * project. The rest are left for the next pass: a task not sent yet stays unchecked.
 */
export const overdueScanLimits = {
  queued: { perPass: 5000, perProject: 1000 },
  inline: { perPass: 100, perProject: 20 },
};

/**
 * Cron: evaluates overdue rules for open tasks past their due date. Each task is sent once per due date (and again
 * only if it changes, or an overdue rule of its project is saved): `automation_overdue_checks` records it, and the
 * runs record each rule's result. One pass is bounded (`overdueScanLimits`, and without a queue a time budget),
 * and projects take turns, so one project with many overdue tasks cannot hold up the others.
 */
export async function runOverdueAutomations(
  env: Env,
  now = new Date(),
  options: { limits?: { perPass: number; perProject: number }; budgetMs?: number } = {},
) {
  if (!hasDatabase(env)) return;
  const automations = createD1AutomationRepository(env);
  const today = now.toISOString().slice(0, 10);
  const queue = env.PROJECTFLARE_QUEUE;
  const limits = options.limits ?? (queue ? overdueScanLimits.queued : overdueScanLimits.inline);
  const tasks = await automations.listOverdueTasks(today, limits);
  const message = (task: (typeof tasks)[number]): AutomationQueueMessage => ({
    type: "automation.evaluate",
    projectId: task.project_id,
    taskId: task.id,
    trigger: { kind: "overdue", dueOn: task.due_on } satisfies AutomationTriggerInput,
  });
  if (queue) {
    // A queue takes at most 100 messages a batch; each batch is recorded once it is sent.
    for (let start = 0; start < tasks.length; start += 100) {
      const batch = tasks.slice(start, start + 100);
      await queue.sendBatch(batch.map((task) => ({ body: message(task) })));
      await automations.markOverdueChecked(batch, new Date().toISOString());
    }
    return;
  }
  const deadline = Date.now() + (options.budgetMs ?? inlineCronBudgetMs);
  for (const task of tasks) {
    if (Date.now() >= deadline) return;
    // Recorded before it runs: a pass stopped during it leaves the run stalled, and stalled-run recovery goes on.
    await automations.markOverdueChecked([task], new Date().toISOString());
    await evaluateAutomations(env, message(task)).catch((error: unknown) => console.error(error));
  }
}
