/**
 * Starts automation runs: for a queue message, a retry of a failed run, stalled runs and overdue tasks (the cron).
 * What runs, and which run may be retried or ends, is decided in core (`evaluateAutomationsUseCase`,
 * `usecases/manage-automations`); this builds their ports and decides how evaluations are delivered: a Queue
 * message per change when the queue is bound (retried on failure), inline otherwise, within a time budget.
 */
import { evaluateAutomationsUseCase } from "@projectflare/core/application/usecases/run-automations";
import {
  deleteOldAutomationBudgetsUseCase,
  resumeStalledAutomationsUseCase,
  retryAutomationRunUseCase,
  runOverdueAutomationsUseCase,
} from "@projectflare/core/application/usecases/manage-automations";
import { overdueScanLimits, stalledRunLimits } from "@projectflare/core/domain/automation";
import type { AutomationDispatch } from "@projectflare/core/ports/automation";
import type { AutomationQueueMessage } from "@projectflare/core/ports/queue";
import { createD1AutomationRepository } from "../../infrastructure/adapters";
import {
  automationMessageFromJson,
  type AutomationQueueMessageJson,
  automationMessageToJson,
} from "../../infrastructure/task-event-json";
import type { Env } from "../../infrastructure/cloudflare/env";
import { automationPorts } from "./task-flow";

/** Evaluates the rules for one trigger. Throws if an action failed, so the queue retries the message. */
export async function evaluateAutomations(env: Env, message: AutomationQueueMessage) {
  await evaluateAutomationsUseCase(message, automationPorts(env));
}

/** A message from the queue: its events under the names they are sent with (`automationMessageToJson`). */
export async function evaluateQueuedAutomations(env: Env, body: AutomationQueueMessageJson) {
  await evaluateAutomations(env, automationMessageFromJson(body));
}

/** A queue takes at most 100 messages a batch. */
const queueBatchSize = 100;

/**
 * The queue when it is bound; otherwise evaluations run here, until `budgetMs` has passed since the first one was
 * asked for (the rest waits for the next pass). A failed inline evaluation is recorded by its run, and logged.
 */
function automationDispatch(env: Env, budgetMs: number): AutomationDispatch {
  const queue = env.PROJECTFLARE_QUEUE;
  if (queue) {
    return {
      kind: "queue",
      batchSize: queueBatchSize,
      send: async (message) => void (await queue.send(automationMessageToJson(message))),
      sendBatch: async (messages) =>
        void (await queue.sendBatch(messages.map((message) => ({ body: automationMessageToJson(message) })))),
    };
  }
  let deadline: number | null = null;
  return {
    kind: "inline",
    hasTime() {
      deadline ??= Date.now() + budgetMs;
      return Date.now() < deadline;
    },
    evaluate: (message) => evaluateAutomations(env, message).catch((error: unknown) => console.error(error)),
  };
}

/**
 * Runs a failed run again, from its saved message, for its rule only: the actions that finished are skipped
 * (records per action, idempotency keys). Queued when the queue is bound; inline otherwise, its result read back.
 */
export async function retryAutomationRun(env: Env, projectId: string, runId: string) {
  const automations = createD1AutomationRepository(env);
  return retryAutomationRunUseCase(
    { projectId, runId },
    { runs: automations, rules: automations, dispatch: automationDispatch(env, Number.POSITIVE_INFINITY) },
  );
}

/** Stalled-run recovery's limits (core). */
export { stalledRunLimits };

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
  await resumeStalledAutomationsUseCase(
    { now: now.toISOString() },
    { runs: createD1AutomationRepository(env), dispatch: automationDispatch(env, budgetMs) },
  );
}

/** Cron: deletes the automation budgets of chains that ended long ago (docs/limits.md). */
export async function deleteOldAutomationBudgets(env: Env, now = new Date()) {
  await deleteOldAutomationBudgetsUseCase({ now }, createD1AutomationRepository(env));
}

/** The overdue scan's limits per pass (core). */
export { overdueScanLimits };

/**
 * Cron: evaluates overdue rules for open tasks past their due date (core `overdueTaskCriteria`), each once per due
 * date. One pass is bounded (`overdueScanLimits`, and without a queue a time budget), and projects take turns.
 */
export async function runOverdueAutomations(
  env: Env,
  now = new Date(),
  options: { limits?: { perPass: number; perProject: number }; budgetMs?: number } = {},
) {
  await runOverdueAutomationsUseCase(
    { now, limits: options.limits },
    {
      overdue: createD1AutomationRepository(env),
      dispatch: automationDispatch(env, options.budgetMs ?? inlineCronBudgetMs),
      clock: { now: () => new Date().toISOString() },
    },
  );
}
