/**
 * A recurrence's and its runs' rows and core's Recurrence / RecurrenceRun entities, both ways, for D1 and PostgreSQL
 * alike (the same columns): the one place that knows `task_recurrences`' and `task_recurrence_runs`' columns
 * (snake_case, the rule as JSON text, flags as 0/1 and numbers PostgreSQL may give as text).
 */
import {
  checkRecurrenceRule,
  type Recurrence,
  type RecurrencePauseReason,
  type RecurrenceRun,
  type RecurrenceRunStatus,
} from "@projectflare/core/domain/recurrence";
import type { RecurrenceFields, TaskRecurrenceOrigin } from "@projectflare/core/ports/recurrences";
import type { Insertable, Updateable } from "kysely";
import type { Database } from "../database";

type RecurrenceColumns = Database["task_recurrences"];

/** A recurrence as a read gives it: every column but its rule's text parsed, and its template's name. */
export type RecurrenceRow = {
  id: string;
  project_id: string;
  template_id: string | null;
  template_name?: string | null;
  assignee_user_id: string | null;
  milestone_id: string | null;
  rule_json: string;
  timezone: string;
  starts_on: string;
  ends_on: string | null;
  due_offset_days: number | string;
  start_on_occurrence: number | string | boolean;
  skip_if_open: number | string | boolean;
  next_run_at: string | null;
  paused_at: string | null;
  paused_reason: string | null;
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
};

export type RecurrenceRunRow = {
  id: string;
  recurrence_id: string;
  occurrence_date: string;
  status: string;
  task_id: string | null;
  attempts: number | string;
  error: string | null;
  created_at: string;
  updated_at: string;
};

const flag = (value: number | string | boolean) => value === true || Number(value) === 1;

export function recurrenceFromRow(row: RecurrenceRow): Recurrence {
  return {
    id: row.id,
    projectId: row.project_id,
    templateId: row.template_id,
    ...(row.template_name === undefined ? {} : { templateName: row.template_name }),
    assigneeUserId: row.assignee_user_id,
    milestoneId: row.milestone_id,
    rule: checkRecurrenceRule(row.rule_json),
    timezone: row.timezone,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    dueOffsetDays: Number(row.due_offset_days),
    startOnOccurrence: flag(row.start_on_occurrence),
    skipIfOpen: flag(row.skip_if_open),
    nextRunAt: row.next_run_at,
    pausedAt: row.paused_at,
    // Checked when it was written (a CHECK mirrors core's reasons).
    pausedReason: row.paused_reason as RecurrencePauseReason | null,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function recurrenceToRow(recurrence: Recurrence): Insertable<RecurrenceColumns> {
  return {
    id: recurrence.id,
    project_id: recurrence.projectId,
    template_id: recurrence.templateId,
    assignee_user_id: recurrence.assigneeUserId,
    milestone_id: recurrence.milestoneId,
    rule_json: JSON.stringify(recurrence.rule),
    timezone: recurrence.timezone,
    starts_on: recurrence.startsOn,
    ends_on: recurrence.endsOn,
    due_offset_days: recurrence.dueOffsetDays,
    start_on_occurrence: recurrence.startOnOccurrence ? 1 : 0,
    skip_if_open: recurrence.skipIfOpen ? 1 : 0,
    next_run_at: recurrence.nextRunAt,
    paused_at: recurrence.pausedAt,
    paused_reason: recurrence.pausedReason,
    created_by_user_id: recurrence.createdByUserId,
    created_at: recurrence.createdAt,
    updated_at: recurrence.updatedAt,
  };
}

/** The columns a change writes: only the fields it gives, and `now` as its time. */
export function recurrencePatchToRow(fields: Partial<RecurrenceFields>, now: string): Updateable<RecurrenceColumns> {
  const columns: Updateable<RecurrenceColumns> = { updated_at: now };
  if (fields.templateId !== undefined) columns.template_id = fields.templateId;
  if (fields.assigneeUserId !== undefined) columns.assignee_user_id = fields.assigneeUserId;
  if (fields.milestoneId !== undefined) columns.milestone_id = fields.milestoneId;
  if (fields.rule !== undefined) columns.rule_json = JSON.stringify(fields.rule);
  if (fields.timezone !== undefined) columns.timezone = fields.timezone;
  if (fields.startsOn !== undefined) columns.starts_on = fields.startsOn;
  if (fields.endsOn !== undefined) columns.ends_on = fields.endsOn;
  if (fields.dueOffsetDays !== undefined) columns.due_offset_days = fields.dueOffsetDays;
  if (fields.startOnOccurrence !== undefined) columns.start_on_occurrence = fields.startOnOccurrence ? 1 : 0;
  if (fields.skipIfOpen !== undefined) columns.skip_if_open = fields.skipIfOpen ? 1 : 0;
  if (fields.nextRunAt !== undefined) columns.next_run_at = fields.nextRunAt;
  return columns;
}

export function recurrenceRunFromRow(row: RecurrenceRunRow): RecurrenceRun {
  return {
    id: row.id,
    recurrenceId: row.recurrence_id,
    occurrenceDate: row.occurrence_date,
    // Checked when it was written (a CHECK mirrors core's statuses).
    status: row.status as RecurrenceRunStatus,
    taskId: row.task_id,
    attempts: Number(row.attempts),
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** The recurrence that made a task, as `findByTask` reads it. */
export function taskRecurrenceOriginFromRow(row: {
  id: string;
  template_name: string | null;
  occurrence_date: string;
}): TaskRecurrenceOrigin {
  return { id: row.id, templateName: row.template_name, occurrenceDate: row.occurrence_date };
}
