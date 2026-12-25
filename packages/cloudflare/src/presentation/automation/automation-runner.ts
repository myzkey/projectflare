/**
 * Runs automation rules. Changes go through the same task actions as people's (source "automation", depth + 1),
 * so they are validated, recorded in the history, and may trigger cascading rules up to the depth limit.
 *
 * Delivery: a Queue message per change when the queue is bound (retried on failure), inline otherwise.
 *
 * Runs: each (rule, trigger) has one row in automation_runs, taken under a lease. The actions the rule had when
 * its conditions matched are stored with it; each action that finishes is recorded in automation_action_runs.
 * A retry (a failed run, or a running one whose lease ran out because its worker stopped) runs the rest of the
 * stored actions without evaluating the conditions again. The cron sends stalled runs' messages again.
 *
 * At least once: a step outside the database (a webhook, a notification channel) can happen and then not be
 * recorded. A webhook gets `runId:actionIndex` as Idempotency-Key, the same on every retry and different for
 * each webhook of a rule, so a receiver can drop a repeat. An in-app notification gets an id from the run and
 * the action, and is made once.
 *
 * Order: rules are evaluated in the order they were made, each against the task as the rules before it left it.
 */
import {
  type AutomationAction,
  type AutomationRule,
  type AutomationTriggerInput,
  renderTemplate,
  ruleMatches,
  taskPatchFor,
  triggerDepth,
  triggerKey,
} from "@projectflare/core/domain/automation";
import { ApplicationError } from "@projectflare/core/domain/errors";
import type { Task } from "@projectflare/core/domain/task";
import type { TaskEvent } from "@projectflare/core/domain/task-history";
import type { AutomationQueueMessage } from "@projectflare/core/ports/queue";
import { createD1AutomationRepository } from "../../infrastructure/database/repositories/automation-repository";
import { createTaskUseCasePorts } from "../../infrastructure/database/repositories/task-repository";
import type { Env } from "../../infrastructure/cloudflare/env";
import { hasDatabase } from "../../infrastructure/database/database";

/** After a change: evaluate the project's rules for its events, if the project has any. */
export async function scheduleAutomations(env: Env, projectId: string, taskId: string, events: TaskEvent[]) {
  if (!events.length || !hasDatabase(env)) return;
  const automations = createD1AutomationRepository(env);
  if (!(await automations.hasEnabledRules(projectId))) return;
  const message: AutomationQueueMessage = {
    type: "automation.evaluate",
    projectId,
    taskId,
    trigger: { kind: "events", events },
  };
  if (env.PROJECTFLARE_QUEUE) await env.PROJECTFLARE_QUEUE.send(message);
  else await evaluateAutomations(env, message);
}

/** How long a run is held before another worker may take it over: longer than a queue consumer can run (15 min). */
export const automationLeaseMs = 20 * 60 * 1000;

/** Evaluates the rules for one trigger. Throws if an action failed, so the queue retries the message. */
export async function evaluateAutomations(env: Env, message: AutomationQueueMessage) {
  const automations = createD1AutomationRepository(env);
  const tasks = createTaskUseCasePorts(env).tasks;
  const rules = (await automations.listRules(message.projectId, true)).filter(
    (rule) => !message.ruleId || rule.id === message.ruleId,
  );
  // The message's own trigger and task: a stalled run sent again by the cron carries its rule id, not saved here.
  const { ruleId: _ruleId, ...stored } = message;
  const failures: string[] = [];
  for (const rule of rules) {
    // Read again for each rule: it sees what the rules before it changed.
    const task = await tasks.findById(message.taskId);
    if (!task || task.project_id !== message.projectId) return;
    const now = new Date();
    const key = triggerKey(message.trigger, task.id);
    const lease = new Date(now.getTime() + automationLeaseMs).toISOString();
    // A run to go on with comes first, matching or not now: its conditions held when it started.
    const resumed = await automations.resumeRun({
      ruleId: rule.id,
      triggerKey: key,
      now: now.toISOString(),
      leaseExpiresAt: lease,
    });
    const run =
      resumed ??
      (ruleMatches(rule, message.trigger, task)
        ? await automations.claimRun({
            ruleId: rule.id,
            projectId: rule.project_id,
            taskId: task.id,
            triggerKey: key,
            now: now.toISOString(),
            leaseExpiresAt: lease,
            actions: rule.actions,
            message: stored,
          })
        : null);
    if (!run) continue;
    try {
      // A run from before actions were stored goes on with the rule's.
      const actions = run.actions ?? rule.actions;
      const finished = run.attempts > 1 ? await automations.finishedActions(run.id) : new Set<number>();
      let current = task;
      for (const [index, action] of actions.entries()) {
        if (finished.has(index)) continue;
        const changed = await runAction(env, {
          rule,
          action,
          index,
          task: current,
          runId: run.id,
          depth: triggerDepth(message.trigger) + 1,
        });
        await automations.finishAction(run.id, index, new Date().toISOString());
        // The next action (a webhook's body, a notification's text) sees the change.
        if (changed) current = (await tasks.findById(task.id)) ?? current;
      }
      await automations.finishRun(run.id, run.attempts, "succeeded", null, new Date().toISOString());
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      await automations.finishRun(run.id, run.attempts, "failed", reason.slice(0, 500), new Date().toISOString());
      failures.push(`${rule.name}: ${reason}`);
    }
  }
  if (failures.length) throw new Error(`automation failed: ${failures.join("; ")}`);
}

/** Runs one action. True when it changed the task. */
async function runAction(
  env: Env,
  run: { rule: AutomationRule; action: AutomationAction; index: number; task: Task; runId: string; depth: number },
): Promise<boolean> {
  const { action, task, rule } = run;
  const patch = taskPatchFor(action, new Date().toISOString().slice(0, 10));
  if (patch) {
    // Imported here to keep the action module free of a cycle (it schedules automations).
    const { updateTask } = await import("../http/actions");
    await updateTask(env, task.id, patch, {
      actorUserId: null,
      actorType: "automation",
      source: "automation",
      operationId: `auto_${run.runId}`,
      automationDepth: run.depth,
    });
    return true;
  }
  if (action.type === "notify") {
    const { notifyProject } = await import("../http/actions");
    await notifyProject(
      env,
      task.project_id,
      {
        title: renderTemplate(action.title, task),
        body: renderTemplate(action.body, task),
        source: "automation",
      },
      { id: `auto_${run.runId}_${run.index}` },
    );
    return false;
  }
  if (action.type === "webhook") {
    const idempotencyKey = `${run.runId}:${run.index}`;
    const response = await fetch(action.url, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": idempotencyKey },
      body: JSON.stringify({ rule: { id: rule.id, name: rule.name }, task, runId: run.runId, actionIndex: run.index }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`webhook answered ${response.status}`);
  }
  return false;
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
