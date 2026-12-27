import { ApplicationError } from "./errors";
import { notificationLimits } from "./notification";
import { checkOutboundUrl, maskedUrl } from "./outbound-url";
import { isOpenTask, type Task, taskFieldKeys, type TaskStatusFlags, taskPriorities } from "./task";
import type { TaskEvent } from "./task-history";
import { invalid, parseBoolean, parseEnum, parseId, parseInteger, parseName, parseText } from "./values";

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

/** The time before which automation budgets are deleted: their chains ended long ago. */
export function automationBudgetsExpireBefore(now: Date): Date {
  return new Date(now.getTime() - automationBudgetRetentionDays * 24 * 60 * 60 * 1000);
}

/** The errors a stalled run that can never go on ends with (shown in Recent runs). */
export const stalledRunErrors = {
  ruleDisabled: "automation_rule_disabled: the rule was turned off before the run finished",
  tooManyStops: (attempts: number) =>
    `automation_run_stalled: its worker stopped ${attempts} times; retry it from Recent runs`,
  unreadable: "automation_run_unreadable: its saved message cannot be read",
} as const;

/**
 * How a stalled run (running, its lease run out) that can never go on ends, so it does not hold up the others; null
 * when it can go on (its message is sent again). In this order: its rule was turned off (skipped), its worker stopped
 * `stalledRunLimits.attempts` times (failed, it can still be retried), its saved message cannot be read (failed).
 * A run whose rule is gone (`ruleEnabled` null) is not "turned off".
 */
export function deadStalledRunEnd(
  run: { ruleEnabled: boolean | null; attempts: number; messageUnreadable: boolean },
  maxAttempts: number = stalledRunLimits.attempts,
): { status: "failed" | "skipped"; error: string } | null {
  if (run.ruleEnabled === false) return { status: "skipped", error: stalledRunErrors.ruleDisabled };
  if (run.attempts >= maxAttempts) return { status: "failed", error: stalledRunErrors.tooManyStops(maxAttempts) };
  if (run.messageUnreadable) return { status: "failed", error: stalledRunErrors.unreadable };
  return null;
}

/** A task the overdue scan sends, with what its record (`markOverdueChecked`) keeps. */
export type OverdueTask = { id: string; project_id: string; due_on: string; updated_at: string };

/** One pass of the overdue scan: the day it is (UTC, YYYY-MM-DD) and how many tasks it takes. */
export type OverdueScan = { today: string; perPass: number; perProject: number };

/**
 * Which tasks the overdue scan takes, and in what order: the specification the repository's query implements
 * (`isOverdueCandidate` and `overdueInTurns` say the same for a list in memory).
 * - only projects with an enabled rule whose trigger is `trigger`;
 * - open tasks (`isOpenTask` in domain/task: a status neither done nor archived, or no longer defined) with a due
 *   date before today;
 * - not sent yet for their due date and last change (a record with the same `due_on` and `updated_at`);
 * - at most `perProject` of each project and `perPass` in all, taken in turns: every project's first (by due date,
 *   then id), then every project's second, and so on, so one project with many cannot hold up the others.
 */
export const overdueTaskCriteria = {
  trigger: "task.overdue",
  order: ["due_on", "id"],
  sentOncePer: ["due_on", "updated_at"],
} as const satisfies { trigger: AutomationTrigger["type"]; order: string[]; sentOncePer: string[] };

/** The scan for a pass at `now`: with a queue it takes more than when it evaluates inline. */
export function overdueScanFor(
  now: Date,
  queued: boolean,
  limits?: { perPass: number; perProject: number },
): OverdueScan {
  const taken = limits ?? (queued ? overdueScanLimits.queued : overdueScanLimits.inline);
  return { today: now.toISOString().slice(0, 10), perPass: taken.perPass, perProject: taken.perProject };
}

/**
 * Whether a task is one the scan takes (`overdueTaskCriteria`), given its status (null: no longer defined) and its
 * record, if any.
 */
export function isOverdueCandidate(
  task: { due_on: string | null; updated_at: string; status: TaskStatusFlags | null },
  checked: { due_on: string; task_updated_at: string } | null,
  today: string,
): boolean {
  if (task.due_on === null || task.due_on >= today || !isOpenTask(task.status)) return false;
  return !(checked && checked.due_on === task.due_on && checked.task_updated_at === task.updated_at);
}

/** The candidates of a scan in the order it takes them, within its limits (`overdueTaskCriteria`). */
export function overdueInTurns<T extends { id: string; project_id: string; due_on: string }>(
  candidates: T[],
  limits: { perPass: number; perProject: number },
): T[] {
  const byDue = (a: T, b: T) => compare(a.due_on, b.due_on) || compare(a.id, b.id);
  const turns = new Map<string, number>();
  const ranked = [...candidates].sort((a, b) => compare(a.project_id, b.project_id) || byDue(a, b));
  return ranked
    .map((task) => {
      const turn = (turns.get(task.project_id) ?? 0) + 1;
      turns.set(task.project_id, turn);
      return { task, turn };
    })
    .filter((entry) => entry.turn <= limits.perProject)
    .sort((a, b) => a.turn - b.turn || byDue(a.task, b.task))
    .slice(0, limits.perPass)
    .map((entry) => entry.task);
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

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

const triggerTypes = ["task.created", "task.status_changed", "task.field_changed", "task.overdue"] as const;
const conditionFields = [
  "status",
  "priority",
  "assignee_user_id",
  "category_id",
  "milestone_id",
  "tags",
  "due_on",
] as const;
const conditionOps = ["eq", "neq", "in", "empty", "not_empty", "contains"] as const;
const actionTypes = ["set_status", "assign", "set_priority", "set_due", "notify", "webhook"] as const;

/** How long each part of a rule may be (docs/limits.md); a longer one is refused, not cut. */
export const automationTextLimits = {
  name: 120,
  /** A trigger's field, from and to: field names and status ids. */
  triggerValue: 100,
  /** One condition value, and how many a list of values may hold. */
  conditionValue: 200,
  conditionValues: 100,
  /** A status or user id an action names. */
  actionId: 200,
  notifyTitle: notificationLimits.title,
  notifyBody: notificationLimits.body,
  maxSetDueDays: 3650,
} as const;

type Fail = (field: string) => never;

/** An object as sent (not null, not a list), or the failure. */
function objectOf(value: unknown, field: string, fail: Fail): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail(field);
  return value as Record<string, unknown>;
}

/** Runs a value object's parse function, answering any refusal with the rule's own code (and the field). */
function check<T>(parse: () => T, field: string, fail: Fail): T {
  try {
    return parse();
  } catch (error) {
    if (error instanceof ApplicationError && error.status === 400) return fail(field);
    throw error;
  }
}

/**
 * A rule as sent, rebuilt from the keys it may have and nothing else: every part goes through a value object, so
 * what is saved is bounded and typed however the rule was sent. `enabled` and `cascade` are true or false (left
 * out: on, and not cascading). Each part answers 400 with its code and field: `automation_name_required`,
 * `invalid_automation_trigger`, `invalid_automation_conditions`, `invalid_automation_actions`, `invalid_field`.
 */
export function validateAutomationRule(input: Record<string, unknown>): Omit<AutomationRule, "id" | "project_id"> {
  const name = parseName(input.name, {
    field: "name",
    max: automationTextLimits.name,
    codes: { type: "automation_name_required", required: "automation_name_required" },
  });
  const trigger = parseTrigger(input.trigger);

  const conditionsFail: Fail = (field) => invalid("invalid_automation_conditions", field);
  const sentConditions = input.conditions ?? [];
  if (!Array.isArray(sentConditions) || sentConditions.length > maxConditions) conditionsFail("conditions");
  const conditions = (sentConditions as unknown[]).map((condition, index) =>
    parseCondition(condition, `conditions[${index}]`, conditionsFail),
  );

  const actionsFail: Fail = (field) => invalid("invalid_automation_actions", field);
  const sentActions = input.actions ?? [];
  if (!Array.isArray(sentActions) || !sentActions.length || sentActions.length > maxActions) actionsFail("actions");
  const actions = (sentActions as unknown[]).map((action, index) =>
    parseAction(action, `actions[${index}]`, actionsFail),
  );

  return {
    name,
    enabled: input.enabled === undefined ? true : parseBoolean(input.enabled, { field: "enabled" }),
    trigger,
    conditions,
    actions,
    cascade: input.cascade === undefined ? false : parseBoolean(input.cascade, { field: "cascade" }),
  };
}

function parseTrigger(value: unknown): AutomationTrigger {
  const fail: Fail = (field) => invalid("invalid_automation_trigger", field);
  const trigger = objectOf(value, "trigger", fail);
  const type = check(() => parseEnum(trigger.type, triggerTypes, { field: "trigger.type" }), "trigger.type", fail);
  /** A field name or status id: one line, at most 100 characters. */
  const short = (key: string) =>
    check(
      () => parseName(trigger[key], { field: `trigger.${key}`, max: automationTextLimits.triggerValue }),
      `trigger.${key}`,
      fail,
    );
  switch (type) {
    case "task.status_changed": {
      // Left out or blank: any status.
      const optional = (key: "from" | "to") => {
        const sent = trigger[key];
        return sent === undefined || sent === null || (typeof sent === "string" && !sent.trim()) ? null : short(key);
      };
      const from = optional("from");
      const to = optional("to");
      return { type, ...(from ? { from } : {}), ...(to ? { to } : {}) };
    }
    case "task.field_changed":
      return { type, field: short("field") };
    default:
      return { type };
  }
}

function parseCondition(value: unknown, field: string, fail: Fail): AutomationCondition {
  const condition = objectOf(value, field, fail);
  const conditionField = check(
    () => parseEnum(condition.field, conditionFields, { field: `${field}.field` }),
    `${field}.field`,
    fail,
  );
  const op = check(() => parseEnum(condition.op, conditionOps, { field: `${field}.op` }), `${field}.op`, fail);
  const text = (item: unknown, at: string) =>
    check(() => parseText(item, { field: at, max: automationTextLimits.conditionValue }), at, fail);
  const sent = condition.value;
  let conditionValue: AutomationCondition["value"];
  if (sent === undefined || sent === null) conditionValue = null;
  else if (typeof sent === "string") conditionValue = text(sent, `${field}.value`);
  else if (Array.isArray(sent)) {
    if (sent.length > automationTextLimits.conditionValues) fail(`${field}.value`);
    conditionValue = sent.map((item, index) => text(item, `${field}.value[${index}]`));
  } else return fail(`${field}.value`);
  return { field: conditionField, op, value: conditionValue };
}

function parseAction(value: unknown, field: string, fail: Fail): AutomationAction {
  const action = objectOf(value, field, fail);
  const type = check(() => parseEnum(action.type, actionTypes, { field: `${field}.type` }), `${field}.type`, fail);
  const at = (key: string) => `${field}.${key}`;
  switch (type) {
    case "set_status":
      return {
        type,
        status: check(
          () => parseName(action.status, { field: at("status"), max: automationTextLimits.actionId }),
          at("status"),
          fail,
        ),
      };
    case "assign":
      return {
        type,
        userId:
          action.userId === null || action.userId === undefined
            ? null
            : check(() => parseId(action.userId, { field: at("userId") }), at("userId"), fail),
      };
    case "set_priority":
      return {
        type,
        priority: check(
          () => parseEnum(action.priority, taskPriorities, { field: at("priority") }),
          at("priority"),
          fail,
        ),
      };
    case "set_due": {
      const max = automationTextLimits.maxSetDueDays;
      return {
        type,
        inDays: check(() => parseInteger(action.inDays, { field: at("inDays"), min: -max, max }), at("inDays"), fail),
      };
    }
    case "notify":
      return {
        type,
        title: check(
          () => parseName(action.title, { field: at("title"), max: automationTextLimits.notifyTitle }),
          at("title"),
          fail,
        ),
        body: check(
          () => parseText(action.body, { field: at("body"), max: automationTextLimits.notifyBody }),
          at("body"),
          fail,
        ),
      };
    case "webhook":
      // The URL as checkOutboundUrl gives it back (trimmed), never as sent.
      return { type, url: checkOutboundUrl(action.url, "invalid_automation_actions", at("url")) };
  }
}

/**
 * A notify action's title and body for one task: the placeholders filled in, then cut to the notification limits
 * (a long task title can make a title of 200 characters longer). A title that comes out blank is the rule's name.
 */
export function renderedNotification(
  action: Extract<AutomationAction, { type: "notify" }>,
  task: Task,
  ruleName: string,
): { title: string; body: string } {
  const title = fitText(renderTemplate(action.title, task).replace(/\s+/g, " ").trim(), notificationLimits.title);
  const body = fitText(renderTemplate(action.body, task).trim(), notificationLimits.body);
  return { title: title || fitText(ruleName, notificationLimits.title), body: body || title || ruleName };
}

/** At most `max` UTF-16 units, never ending in half a surrogate pair. */
function fitText(text: string, max: number): string {
  if (text.length <= max) return text;
  const last = text.charCodeAt(max - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? max - 1 : max);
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
  const actual = task[taskFieldKeys[condition.field]] as string | string[] | null;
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
  return text.replace(
    /\{\{\s*task\.(title|status|due_on|id|priority)\s*\}\}/g,
    (_match, field: "title" | "status" | "due_on" | "id" | "priority") => String(task[taskFieldKeys[field]] ?? ""),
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
