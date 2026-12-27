import type { AutomationRule } from "../domain/automation";
import type { MetricsStatus, MetricsTask, StatusChange } from "../domain/task-metrics";
import type { TaskEvent } from "../domain/task-history";

/** How many status changes to read, and which end of the range to keep when there are more. */
export type StatusChangeBound = { limit: number; keep: "newest" | "oldest" };

export type TaskHistoryRepository = {
  listTaskEvents(taskId: string, page: { limit: number; before: string | null }): Promise<TaskEvent[]>;
  /**
   * Status changes of the project's tasks since a time, and before `until` when given (for metrics and reports),
   * oldest first: at most `bound.limit`, the newest or the oldest of them as `bound.keep` says.
   */
  listStatusChanges(
    projectId: string,
    range: { since: string; until?: string },
    bound: StatusChangeBound,
  ): Promise<StatusChange[]>;
  /** Tasks created since a time, or whose status changed since then (before `until` when given), at most `maxTasksPerProject`. */
  listMetricsTasks(projectId: string, since: string, until?: string): Promise<MetricsTask[]>;
  listStatuses(projectId: string): Promise<MetricsStatus[]>;
};

export type AutomationRuleRepository = {
  listRules(projectId: string, onlyEnabled?: boolean): Promise<AutomationRule[]>;
  /** `now` (the use case's clock time) is the rule's updated_at, and its created_at when it is new. */
  saveRule(rule: AutomationRule, userId: string | null, isNew: boolean, now: string): Promise<boolean>;
  deleteRule(projectId: string, ruleId: string): Promise<boolean>;
  /** Whether the user may be the target of an "assign" action (a project member). */
  isAssignable(projectId: string, userId: string): Promise<boolean>;
  statusExists(projectId: string, statusId: string): Promise<boolean>;
};
