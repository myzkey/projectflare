/**
 * How HTTP shows recurrences, their runs and the recurrence a task came from: core's Recurrence, RecurrenceRun and
 * TaskRecurrenceOrigin as the JSON clients have always read (snake_case keys, which `json()` turns into camelCase on
 * the way out, as it does for every answer). The one place that knows this shape.
 */
import type {
  Recurrence,
  RecurrencePauseReason,
  RecurrenceRule,
  RecurrenceRun,
  RecurrenceRunStatus,
} from "@projectflare/core/domain/recurrence";
import type { TaskRecurrenceOrigin } from "@projectflare/core/ports/recurrences";

export type RecurrenceRunJson = {
  id: string;
  recurrence_id: string;
  occurrence_date: string;
  status: RecurrenceRunStatus;
  task_id: string | null;
  attempts: number;
  error: string | null;
  created_at: string;
  updated_at: string;
};

export type RecurrenceJson = {
  id: string;
  project_id: string;
  template_id: string | null;
  template_name?: string | null;
  assignee_user_id: string | null;
  milestone_id: string | null;
  rule: RecurrenceRule;
  timezone: string;
  starts_on: string;
  ends_on: string | null;
  due_offset_days: number;
  start_on_occurrence: boolean;
  skip_if_open: boolean;
  next_run_at: string | null;
  paused_at: string | null;
  paused_reason: RecurrencePauseReason | null;
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
  last_run?: RecurrenceRunJson | null;
};

export function presentRecurrenceRun(run: RecurrenceRun): RecurrenceRunJson {
  return {
    id: run.id,
    recurrence_id: run.recurrenceId,
    occurrence_date: run.occurrenceDate,
    status: run.status,
    task_id: run.taskId,
    attempts: run.attempts,
    error: run.error,
    created_at: run.createdAt,
    updated_at: run.updatedAt,
  };
}

export function presentRecurrence(recurrence: Recurrence): RecurrenceJson {
  return {
    id: recurrence.id,
    project_id: recurrence.projectId,
    template_id: recurrence.templateId,
    ...(recurrence.templateName === undefined ? {} : { template_name: recurrence.templateName }),
    assignee_user_id: recurrence.assigneeUserId,
    milestone_id: recurrence.milestoneId,
    rule: recurrence.rule,
    timezone: recurrence.timezone,
    starts_on: recurrence.startsOn,
    ends_on: recurrence.endsOn,
    due_offset_days: recurrence.dueOffsetDays,
    start_on_occurrence: recurrence.startOnOccurrence,
    skip_if_open: recurrence.skipIfOpen,
    next_run_at: recurrence.nextRunAt,
    paused_at: recurrence.pausedAt,
    paused_reason: recurrence.pausedReason,
    created_by_user_id: recurrence.createdByUserId,
    created_at: recurrence.createdAt,
    updated_at: recurrence.updatedAt,
    ...(recurrence.lastRun === undefined
      ? {}
      : { last_run: recurrence.lastRun && presentRecurrenceRun(recurrence.lastRun) }),
  };
}

export function presentRecurrences(recurrences: Recurrence[]): RecurrenceJson[] {
  return recurrences.map(presentRecurrence);
}

export function presentRecurrenceRuns(runs: RecurrenceRun[]): RecurrenceRunJson[] {
  return runs.map(presentRecurrenceRun);
}

/** The recurrence a task came from, or null. */
export function presentTaskRecurrenceOrigin(origin: TaskRecurrenceOrigin | null) {
  return origin && { id: origin.id, template_name: origin.templateName, occurrence_date: origin.occurrenceDate };
}
