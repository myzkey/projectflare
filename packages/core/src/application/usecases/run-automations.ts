/**
 * Runs automation rules. Changes go through the same task flow as people's (source "automation", depth + 1),
 * so they are validated, recorded in the history, and may trigger cascading rules up to the depth limit.
 *
 * Runs: each (rule, trigger) has one row, taken under a lease. The actions the rule had when its conditions matched
 * are stored with it; each action that finishes is recorded. A retry (a failed run, or a running one whose lease
 * ran out because its worker stopped) runs the rest of the stored actions without evaluating the conditions again.
 *
 * At least once: a step outside the database (a webhook, a notification channel) can happen and then not be
 * recorded. A webhook gets `runId:actionIndex` as Idempotency-Key, the same on every retry and different for
 * each webhook of a rule, so a receiver can drop a repeat. An in-app notification gets an id from the run and
 * the action, and is made once.
 *
 * Order: rules are evaluated in the order they were made, each against the task as the rules before it left it.
 *
 * Budget: every change an automation makes carries the operation that started the chain (`rootOperationOf`). A new
 * run counts its actions against that change's and that operation's budgets (`automationBudget`) before it runs;
 * one that does not fit is recorded as skipped, and no more runs start for the chain. So one change, or one bulk
 * change, causes a bounded number of actions however many rules cascade.
 */
import {
  automationBudgetsFor,
  type AutomationAction,
  type AutomationRule,
  renderedNotification,
  rootOperationOf,
  ruleMatches,
  taskPatchFor,
  triggerDepth,
  triggerKey,
} from "../../domain/automation";
import type { Task } from "../../domain/task";
import type { AutomationQueueMessage } from "../../ports/queue";
import type { AutomationPorts, TaskUpdateRequest } from "../../ports/task-flow";
import { notifyProjectUseCase } from "./manage-notifications";
import { updateTaskFlowUseCase } from "./task-flow";

/** How long a run is held before another worker may take it over: longer than a queue consumer can run (15 min). */
export const automationLeaseMs = 20 * 60 * 1000;

/** Evaluates the rules for one trigger. Throws if an action failed, so the queue retries the message. */
export async function evaluateAutomationsUseCase(message: AutomationQueueMessage, ports: AutomationPorts) {
  const { automations } = ports;
  const { tasks, clock } = ports.flow;
  const budgets = automationBudgetsFor(message.trigger, message.taskId);
  // A chain that used up its budget starts nothing more; a run sent again for its rule (a retry) still goes on.
  let spent = await automations.budgetSpent(budgets.map((budget) => budget.key));
  if (spent && !message.ruleId) return;
  const rules = (await automations.listRules(message.projectId, true)).filter(
    (rule) => !message.ruleId || rule.id === message.ruleId,
  );
  // A run sent again for its rule (a stalled one, from the cron) that cannot go on is ended, not left running:
  // otherwise the cron would send it again every hour.
  const endStalled = async (error: string) => {
    if (!message.ruleId) return;
    await automations.finishStalledRun({
      ruleId: message.ruleId,
      triggerKey: triggerKey(message.trigger, message.taskId),
      status: "skipped",
      error,
      now: clock.now(),
    });
  };
  if (message.ruleId && !rules.length) {
    return endStalled("automation_rule_disabled: the rule was turned off or deleted before the run finished");
  }
  // The message's own trigger and task: a stalled run sent again by the cron carries its rule id, not saved here.
  const { ruleId: _ruleId, ...stored } = message;
  const rootOperationId = rootOperationOf(message.trigger, message.taskId);
  const failures: string[] = [];
  for (const rule of rules) {
    // Read again for each rule: it sees what the rules before it changed.
    const task = await tasks.findById(message.taskId);
    if (!task || task.projectId !== message.projectId) {
      return endStalled("automation_task_gone: the task was deleted or moved before the run finished");
    }
    const now = clock.now();
    const key = triggerKey(message.trigger, task.id);
    const lease = new Date(Date.parse(now) + automationLeaseMs).toISOString();
    // A run to go on with comes first, matching or not now: its conditions held when it started.
    const resumed = await automations.resumeRun({ ruleId: rule.id, triggerKey: key, now, leaseExpiresAt: lease });
    const run =
      resumed ??
      (!spent && ruleMatches(rule, message.trigger, task)
        ? await automations.claimRun({
            id: ports.flow.ids.create(),
            ruleId: rule.id,
            projectId: rule.projectId,
            taskId: task.id,
            triggerKey: key,
            now,
            leaseExpiresAt: lease,
            actions: rule.actions,
            message: stored,
          })
        : null);
    if (!run) continue;
    try {
      // A run from before actions were stored goes on with the rule's.
      const actions = run.actions ?? rule.actions;
      if (!resumed) {
        // Counted once, when the run starts: a retry goes on with what it was counted for.
        const over = await automations.reserveBudget({
          projectId: rule.projectId,
          budgets,
          amount: actions.length,
          now,
        });
        if (over) {
          spent = true;
          const reason = `automation_budget_exceeded: the change that started this chain reached its limit of ${over.max} automation actions (docs/limits.md)`;
          await automations.finishRun(run.id, run.attempts, "skipped", reason, clock.now());
          continue;
        }
      }
      const finished = run.attempts > 1 ? await automations.finishedActions(run.id) : new Set<number>();
      let current = task;
      for (const [index, action] of actions.entries()) {
        if (finished.has(index)) continue;
        const changed = await runAction(ports, {
          rule,
          action,
          index,
          task: current,
          runId: run.id,
          depth: triggerDepth(message.trigger) + 1,
          rootOperationId,
        });
        await automations.finishAction(run.id, index, clock.now());
        // The next action (a webhook's body, a notification's text) sees the change.
        if (changed) current = (await tasks.findById(task.id)) ?? current;
      }
      await automations.finishRun(run.id, run.attempts, "succeeded", null, clock.now());
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      await automations.finishRun(run.id, run.attempts, "failed", reason.slice(0, 500), clock.now());
      failures.push(`${rule.name}: ${reason}`);
    }
  }
  if (failures.length) throw new Error(`automation failed: ${failures.join("; ")}`);
}

/** Runs one action. True when it changed the task. */
async function runAction(
  ports: AutomationPorts,
  run: {
    rule: AutomationRule;
    action: AutomationAction;
    index: number;
    task: Task;
    runId: string;
    depth: number;
    rootOperationId: string;
  },
): Promise<boolean> {
  const { action, task, rule } = run;
  const patch = taskPatchFor(action, ports.flow.clock.now().slice(0, 10));
  if (patch) {
    await updateTaskFlowUseCase(task.id, patch as TaskUpdateRequest, ports.flow, {
      actorUserId: null,
      actorType: "automation",
      source: "automation",
      operationId: `auto_${run.runId}`,
      automationDepth: run.depth,
      rootOperationId: run.rootOperationId,
    });
    return true;
  }
  if (action.type === "notify") {
    await notifyProjectUseCase(
      task.projectId,
      { ...renderedNotification(action, task, rule.name), source: "automation" },
      ports.notifications,
      { id: `auto_${run.runId}_${run.index}` },
    );
    return false;
  }
  if (action.type === "webhook") {
    await ports.webhooks.post(
      action.url,
      { rule: { id: rule.id, name: rule.name }, task, runId: run.runId, actionIndex: run.index },
      { "idempotency-key": `${run.runId}:${run.index}` },
    );
  }
  return false;
}
