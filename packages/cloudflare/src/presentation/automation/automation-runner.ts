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

/** The most stalled runs one cron pass sends again. */
const stalledRunsPerPass = 50;

/** Cron: sends again the messages of runs whose worker stopped (running, lease run out), for their rule only. */
export async function resumeStalledAutomations(env: Env, now = new Date()) {
  if (!hasDatabase(env)) return;
  const automations = createD1AutomationRepository(env);
  for (const message of await automations.listStalledRuns(now.toISOString(), stalledRunsPerPass)) {
    if (env.PROJECTFLARE_QUEUE) await env.PROJECTFLARE_QUEUE.send(message);
    else await evaluateAutomations(env, message).catch((error: unknown) => console.error(error));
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

/** How many overdue tasks are read at a time, and how many one pass sends before it goes on in a queue message. */
export const overdueScanLimits = { pageSize: 500, perPass: 5000 };

/**
 * Cron: evaluates overdue rules for open tasks past their due date (once per task and due date: the runs
 * record it). Every such task is reached: pages go on from the last task sent (due date, then id). With a
 * queue, a pass sends at most `perPass` tasks and leaves the rest to a scan message that goes on from there;
 * without one, it evaluates every task inline.
 */
export async function runOverdueAutomations(
  env: Env,
  now = new Date(),
  from: { today: string; after: { dueOn: string; id: string } } | null = null,
  limits = overdueScanLimits,
) {
  if (!hasDatabase(env)) return;
  const automations = createD1AutomationRepository(env);
  const today = from?.today ?? now.toISOString().slice(0, 10);
  const queue = env.PROJECTFLARE_QUEUE;
  let after = from?.after ?? null;
  let sent = 0;
  for (;;) {
    if (queue && sent >= limits.perPass && after) {
      await queue.send({ type: "automation.overdue_scan", today, after });
      return;
    }
    const tasks = await automations.listOverdueTasks(today, limits.pageSize, after);
    const messages = tasks.map((task): AutomationQueueMessage => ({
      type: "automation.evaluate",
      projectId: task.project_id,
      taskId: task.id,
      trigger: { kind: "overdue", dueOn: task.due_on } satisfies AutomationTriggerInput,
    }));
    if (queue) {
      // A queue takes at most 100 messages a batch.
      for (let start = 0; start < messages.length; start += 100) {
        await queue.sendBatch(messages.slice(start, start + 100).map((body) => ({ body })));
      }
    } else {
      for (const message of messages) {
        await evaluateAutomations(env, message).catch((error: unknown) => console.error(error));
      }
    }
    sent += tasks.length;
    const last = tasks.at(-1);
    if (!last || tasks.length < limits.pageSize) return;
    after = { dueOn: last.due_on, id: last.id };
  }
}
