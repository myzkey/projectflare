import { ApplicationError } from "./errors";
import { checkOutboundUrl, maskedUrl } from "./outbound-url";
import type { Task } from "./task";
import type { TaskEvent } from "./task-history";

/**
 * Automation rules: a trigger, conditions on the task, and actions. Rules only write through the task use cases,
 * marked as source "automation", so their changes are recorded in the history like anyone else's.
 *
 * Loops are prevented twice: a rule ignores changes made by automations unless it opts in (`cascade`), and nothing
 * runs past `maxAutomationDepth` steps. Each (rule, trigger) runs at most once (see automation_runs).
 */
export const maxAutomationDepth = 3;
const maxActions = 10;
const maxConditions = 10;

/**
 * How many rules a project may have (docs/limits.md), checked where every rule is saved. Only rules that are on
 * count; rules from before the limits keep running, and one that is already counted may still be edited.
 */
export const automationRuleLimits = { enabledRules: 50, cascadingRules: 10, actionsPerRule: maxActions } as const;

/**
 * How many automation actions one change may cause, through every cascade (docs/limits.md): per task changed by a
 * person, webhook or import (the change), and per operation (a bulk change or an import covers many tasks). Once
 * one is used up, no more runs start for it, and the run that would have passed it is recorded as skipped.
 */
export const automationBudget = { perChange: 50, perOperation: 10_000 } as const;

/** How long an automation budget is kept: only while its chain runs, with room for the queue's retries. */
export const automationBudgetRetentionDays = 7;

/**
 * Stalled-run recovery: the most runs one cron pass sends again, and how many times a run's worker may stop before
 * the run is ended as failed (it can still be retried from Recent runs).
 */
export const stalledRunLimits = { perPass: 50, attempts: 10 } as const;

/**
 * The most overdue tasks one cron pass sends (with a queue) or evaluates (without one, inline), in all and per
 * project. The rest are left for the next pass: a task not sent yet stays unchecked.
 */
export const overdueScanLimits = {
  queued: { perPass: 5000, perProject: 1000 },
  inline: { perPass: 100, perProject: 20 },
} as const;

export type AutomationTrigger =
  | { type: "task.created" }
  | { type: "task.status_changed"; from?: string; to?: string }
  | { type: "task.field_changed"; field: string }
  | { type: "task.overdue" };

export type AutomationCondition = {
  field: "status" | "priority" | "assignee_user_id" | "category_id" | "milestone_id" | "tags" | "due_on";
  op: "eq" | "neq" | "in" | "empty" | "not_empty" | "contains";
  value?: string | string[] | null;
};

export type AutomationAction =
  | { type: "set_status"; status: string }
  | { type: "assign"; userId: string | null }
  | { type: "set_priority"; priority: string }
  | { type: "set_due"; inDays: number }
  | { type: "notify"; title: string; body: string }
  | { type: "webhook"; url: string };

export type AutomationRule = {
  id: string;
  project_id: string;
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
  cascade: boolean;
};

const conditionFields = ["status", "priority", "assignee_user_id", "category_id", "milestone_id", "tags", "due_on"];
const conditionOps = ["eq", "neq", "in", "empty", "not_empty", "contains"];

export function validateAutomationRule(input: Record<string, unknown>): Omit<AutomationRule, "id" | "project_id"> {
  const fail = (code: string): never => {
    throw new ApplicationError(code, 400);
  };
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 120) : "";
  if (!name) fail("automation_name_required");
  const trigger = input.trigger as AutomationTrigger | undefined;
  if (
    !trigger ||
    !["task.created", "task.status_changed", "task.field_changed", "task.overdue"].includes(trigger.type) ||
    (trigger.type === "task.field_changed" && typeof trigger.field !== "string")
  ) {
    fail("invalid_automation_trigger");
  }
  const conditions = (input.conditions ?? []) as AutomationCondition[];
  if (!Array.isArray(conditions) || conditions.length > maxConditions) fail("invalid_automation_conditions");
  for (const condition of conditions) {
    if (!conditionFields.includes(condition?.field) || !conditionOps.includes(condition?.op)) {
      fail("invalid_automation_conditions");
    }
  }
  const actions = (input.actions ?? []) as AutomationAction[];
  if (!Array.isArray(actions) || !actions.length || actions.length > maxActions) fail("invalid_automation_actions");
  for (const action of actions) validateAction(action, fail);
  return {
    name,
    enabled: input.enabled !== false,
    trigger: trigger as AutomationTrigger,
    conditions,
    actions,
    cascade: input.cascade === true,
  };
}

function validateAction(action: AutomationAction, fail: (code: string) => never) {
  switch (action?.type) {
    case "set_status":
      if (typeof action.status !== "string" || !action.status) fail("invalid_automation_actions");
      return;
    case "assign":
      if (action.userId !== null && typeof action.userId !== "string") fail("invalid_automation_actions");
      return;
    case "set_priority":
      if (!["low", "medium", "high", "urgent"].includes(action.priority)) fail("invalid_automation_actions");
      return;
    case "set_due":
      if (!Number.isInteger(action.inDays) || Math.abs(action.inDays) > 3650) fail("invalid_automation_actions");
      return;
    case "notify":
      if (typeof action.title !== "string" || typeof action.body !== "string" || !action.title.trim()) {
        fail("invalid_automation_actions");
      }
      return;
    case "webhook":
      if (typeof action.url !== "string") fail("invalid_automation_actions");
      checkOutboundUrl(action.url, "invalid_automation_actions");
      return;
    default:
      fail("invalid_automation_actions");
  }
}

/** A saved rule, as far as the limits count it. */
export type CountedRule = { id: string; enabled: boolean; cascade: boolean };

/**
 * Whether saving `rule` would pass a limit, given the project's rules as saved (`rule` itself among them when it is
 * being edited): the error to answer with, or null. A rule that was already counted for a limit never passes it.
 */
export function automationRuleLimitError(rule: AutomationRule, saved: CountedRule[]): ApplicationError | null {
  const reached = (limit: keyof typeof automationRuleLimits) =>
    new ApplicationError("automation_limit_reached", 409, { limit, max: automationRuleLimits[limit] });
  if (rule.actions.length > automationRuleLimits.actionsPerRule) return reached("actionsPerRule");
  const before = saved.find((other) => other.id === rule.id);
  const others = saved.filter((other) => other.id !== rule.id && other.enabled);
  if (rule.enabled && !before?.enabled && others.length >= automationRuleLimits.enabledRules) {
    return reached("enabledRules");
  }
  const cascading = others.filter((other) => other.cascade).length;
  if (rule.enabled && rule.cascade && !(before?.enabled && before.cascade)) {
    if (cascading >= automationRuleLimits.cascadingRules) return reached("cascadingRules");
  }
  return null;
}

/** A rule's actions for those who may not edit it, and for exports: webhook URLs often carry a secret. */
export function maskedActions(actions: AutomationAction[]): AutomationAction[] {
  return actions.map((action) => (action.type === "webhook" ? { ...action, url: maskedUrl(action.url) } : action));
}

/** What started an evaluation: the events of one operation on one task, or a task found overdue. */
export type AutomationTriggerInput = { kind: "events"; events: TaskEvent[] } | { kind: "overdue"; dueOn: string };

/** The key that makes a rule run at most once for this trigger. */
export function triggerKey(input: AutomationTriggerInput, taskId: string): string {
  if (input.kind === "overdue") return `overdue:${taskId}:${input.dueOn}`;
  return `op:${input.events[0]?.operation_id ?? ""}:${taskId}`;
}

/**
 * The operation that started a chain of automation runs: a person's (or a webhook's, an import's) change, carried
 * by every automation change that follows from it; for an overdue task, the task and due date.
 */
export function rootOperationOf(input: AutomationTriggerInput, taskId: string): string {
  if (input.kind === "overdue") return `overdue:${taskId}:${input.dueOn}`;
  const first = input.events[0];
  return first?.root_operation_id ?? first?.operation_id ?? "";
}

/** The budgets (`automationBudget`) a run for this trigger counts against: the change's, then its operation's. */
export function automationBudgetsFor(input: AutomationTriggerInput, taskId: string) {
  const root = rootOperationOf(input, taskId);
  return [
    { key: `change:${root}:${taskId}`, max: automationBudget.perChange, name: "perChange" as const },
    { key: `operation:${root}`, max: automationBudget.perOperation, name: "perOperation" as const },
  ];
}

/** The depth the events were made at (0 for people). */
export function triggerDepth(input: AutomationTriggerInput) {
  return input.kind === "events" ? Math.max(0, ...input.events.map((event) => event.automation_depth)) : 0;
}

export function ruleMatches(rule: AutomationRule, input: AutomationTriggerInput, task: Task): boolean {
  if (!rule.enabled) return false;
  if (triggerDepth(input) >= maxAutomationDepth) return false;
  if (input.kind === "events" && input.events.some((event) => event.source === "automation") && !rule.cascade) {
    return false;
  }
  if (!triggerFires(rule.trigger, input)) return false;
  return rule.conditions.every((condition) => conditionHolds(condition, task));
}

function triggerFires(trigger: AutomationTrigger, input: AutomationTriggerInput): boolean {
  if (trigger.type === "task.overdue") return input.kind === "overdue";
  if (input.kind !== "events") return false;
  switch (trigger.type) {
    case "task.created":
      return input.events.some((event) => event.field === "created");
    case "task.status_changed":
      return input.events.some(
        (event) =>
          event.field === "status" &&
          (!trigger.from || event.old_value === trigger.from) &&
          (!trigger.to || event.new_value === trigger.to),
      );
    case "task.field_changed":
      return input.events.some((event) => event.field === trigger.field);
  }
}

function conditionHolds(condition: AutomationCondition, task: Task): boolean {
  const actual = task[condition.field] as string | string[] | null;
  const empty = actual === null || actual === "" || (Array.isArray(actual) && !actual.length);
  const values = Array.isArray(condition.value) ? condition.value : [condition.value ?? null];
  switch (condition.op) {
    case "empty":
      return empty;
    case "not_empty":
      return !empty;
    case "eq":
      return actual === condition.value;
    case "neq":
      return actual !== condition.value;
    case "in":
      return values.includes(actual as string);
    case "contains":
      return Array.isArray(actual) && values.some((value) => actual.includes(value as string));
  }
}

/** Replaces {{task.title}}, {{task.status}}, {{task.due_on}}, {{task.id}} in notification texts. */
export function renderTemplate(text: string, task: Task): string {
  return text.replace(/\{\{\s*task\.(title|status|due_on|id|priority)\s*\}\}/g, (_match, key: keyof Task) =>
    String(task[key] ?? ""),
  );
}

/** The task change an action makes (as a task update), or null for actions with outside effects. */
export function taskPatchFor(action: AutomationAction, today: string): Record<string, unknown> | null {
  switch (action.type) {
    case "set_status":
      return { status: action.status };
    case "assign":
      return { assigneeUserId: action.userId };
    case "set_priority":
      return { priority: action.priority };
    case "set_due": {
      const date = new Date(`${today}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() + action.inDays);
      return { dueOn: date.toISOString().slice(0, 10) };
    }
    default:
      return null;
  }
}
