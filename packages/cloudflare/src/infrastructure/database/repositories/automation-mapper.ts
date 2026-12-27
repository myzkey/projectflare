/**
 * An automation rule's and a run's rows and core's AutomationRule / AutomationRunSummary, both ways, for D1 and
 * PostgreSQL alike (the same columns): the one place that knows `automation_rules`' columns (snake_case, flags as 0/1,
 * the trigger, conditions and actions as JSON text in the format rules have always been saved in) and what Recent
 * runs reads of `automation_runs`.
 */
import type { AutomationRule } from "@projectflare/core/domain/automation";
import type { AutomationRunSummary } from "@projectflare/core/ports/automation";

/** A rule as a read gives it. */
export type AutomationRuleRow = {
  id: string;
  project_id: string;
  name: string;
  enabled: number | string | boolean;
  trigger_json: string;
  conditions_json: string;
  actions_json: string;
  cascades: number | string | boolean;
};

export const automationRuleColumns = [
  "id",
  "project_id",
  "name",
  "enabled",
  "trigger_json",
  "conditions_json",
  "actions_json",
  "cascades",
] as const;

const flag = (value: number | string | boolean) => value === true || Number(value) === 1;

/** The rule, or null when its JSON cannot be read (such a rule never runs). */
export function automationRuleFromRow(row: AutomationRuleRow): AutomationRule | null {
  try {
    return {
      id: row.id,
      projectId: row.project_id,
      name: row.name,
      enabled: flag(row.enabled),
      trigger: JSON.parse(row.trigger_json),
      conditions: JSON.parse(row.conditions_json),
      actions: JSON.parse(row.actions_json),
      cascade: flag(row.cascades),
    };
  } catch {
    return null;
  }
}

/** The columns a save writes (its id and project are the insert's). */
export function automationRuleToRow(rule: AutomationRule) {
  return {
    name: rule.name,
    enabled: rule.enabled ? 1 : 0,
    trigger_json: JSON.stringify(rule.trigger),
    conditions_json: JSON.stringify(rule.conditions),
    actions_json: JSON.stringify(rule.actions),
    cascades: rule.cascade ? 1 : 0,
  };
}

/** A run as Recent runs reads it, with its rule's name. */
export type AutomationRunSummaryRow = {
  id: string;
  rule_id: string;
  rule_name: string;
  task_id: string | null;
  trigger_key: string;
  status: string;
  attempts: number | string;
  error: string | null;
  started_at: string;
  finished_at: string | null;
};

export function automationRunSummaryFromRow(row: AutomationRunSummaryRow): AutomationRunSummary {
  return {
    id: row.id,
    ruleId: row.rule_id,
    ruleName: row.rule_name,
    taskId: row.task_id,
    triggerKey: row.trigger_key,
    status: row.status,
    attempts: Number(row.attempts),
    error: row.error,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}
