/**
 * How HTTP shows automation rules and their runs: core's AutomationRule and AutomationRunSummary as the JSON clients
 * have always read (snake_case keys, which `json()` turns into camelCase on the way out, as it does for every answer;
 * a rule's trigger, conditions and actions as they are saved). The one place that knows this shape.
 */
import type {
  AutomationAction,
  AutomationCondition,
  AutomationRule,
  AutomationTrigger,
} from "@projectflare/core/domain/automation";
import type { AutomationRunSummary } from "@projectflare/core/ports/automation";

export type AutomationRuleJson = {
  id: string;
  project_id: string;
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
  cascade: boolean;
};

export type AutomationRunJson = {
  id: string;
  rule_id: string;
  rule_name: string;
  task_id: string | null;
  trigger_key: string;
  status: string;
  attempts: number;
  error: string | null;
  started_at: string;
  finished_at: string | null;
};

export function presentAutomationRule(rule: AutomationRule): AutomationRuleJson {
  return {
    id: rule.id,
    project_id: rule.projectId,
    name: rule.name,
    enabled: rule.enabled,
    trigger: rule.trigger,
    conditions: rule.conditions,
    actions: rule.actions,
    cascade: rule.cascade,
  };
}

export function presentAutomationRules(rules: AutomationRule[]): AutomationRuleJson[] {
  return rules.map(presentAutomationRule);
}

export function presentAutomationRun(run: AutomationRunSummary): AutomationRunJson {
  return {
    id: run.id,
    rule_id: run.ruleId,
    rule_name: run.ruleName,
    task_id: run.taskId,
    trigger_key: run.triggerKey,
    status: run.status,
    attempts: run.attempts,
    error: run.error,
    started_at: run.startedAt,
    finished_at: run.finishedAt,
  };
}

export function presentAutomationRuns(runs: AutomationRunSummary[]): AutomationRunJson[] {
  return runs.map(presentAutomationRun);
}
