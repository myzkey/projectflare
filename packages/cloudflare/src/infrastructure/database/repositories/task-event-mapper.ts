/**
 * A task's recorded changes and core's TaskEvent entity, both ways, for D1 and PostgreSQL alike (the same columns):
 * the one place that knows `task_events`' columns (snake_case, the values as JSON text). The history's read models
 * (StatusChange, MetricsTask) are read here too. The JSON an event travels in with a change's follow-up work is
 * `infrastructure/task-event-json.ts`.
 */
import type { TaskEvent } from "@projectflare/core/domain/task-history";
import type { MetricsTask, StatusChange } from "@projectflare/core/domain/task-metrics";
import type { Insertable } from "kysely";
import type { Database } from "../database";

/** An event as a read gives it (PostgreSQL may give a number as text). */
export type TaskEventRow = {
  id: string;
  task_id: string;
  project_id: string;
  field: string;
  old_value_json: string | null;
  new_value_json: string | null;
  actor_user_id: string | null;
  actor_type: string;
  source: string;
  operation_id: string;
  automation_depth: number | string;
  occurred_at: string;
  /** The actor's name, when read with it. */
  actor_name?: string | null;
};

/** The columns of an event as the history reads it, in the order of TaskEventRow. */
export const taskEventColumns = [
  "id",
  "task_id",
  "project_id",
  "field",
  "old_value_json",
  "new_value_json",
  "actor_user_id",
  "actor_type",
  "source",
  "operation_id",
  "automation_depth",
  "occurred_at",
] as const;

/** A stored JSON value; text that is not JSON (never written so) as it is. */
function parse(value: string | null): unknown {
  try {
    return value === null ? null : JSON.parse(value);
  } catch {
    return value;
  }
}

/** A JSON value as SQLite's json_extract(value, '$') gives it: scalars unwrapped, objects and arrays as JSON text. */
function jsonScalar(value: string | null): unknown {
  const parsed = parse(value);
  return parsed !== null && typeof parsed === "object" ? JSON.stringify(parsed) : parsed;
}

/** A time written by CURRENT_TIMESTAMP (no zone) read as UTC, in ISO 8601. */
function utc(value: string) {
  return /[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value.replace(" ", "T")}Z`;
}

export function taskEventFromRow(row: TaskEventRow): TaskEvent {
  return {
    id: row.id,
    taskId: row.task_id,
    projectId: row.project_id,
    field: row.field,
    oldValue: parse(row.old_value_json),
    newValue: parse(row.new_value_json),
    actorUserId: row.actor_user_id,
    actorType: row.actor_type as TaskEvent["actorType"],
    source: row.source as TaskEvent["source"],
    operationId: row.operation_id,
    automationDepth: Number(row.automation_depth),
    occurredAt: row.occurred_at,
    ...(row.actor_name !== undefined ? { actorName: row.actor_name } : {}),
  };
}

/** An event's columns (its root operation is not stored: it travels with the follow-up work only). */
export function taskEventToRow(event: TaskEvent): Insertable<Database["task_events"]> {
  return {
    id: event.id,
    task_id: event.taskId,
    project_id: event.projectId,
    field: event.field,
    old_value_json: JSON.stringify(event.oldValue ?? null),
    new_value_json: JSON.stringify(event.newValue ?? null),
    actor_user_id: event.actorUserId,
    actor_type: event.actorType,
    source: event.source,
    operation_id: event.operationId,
    automation_depth: event.automationDepth,
    occurred_at: event.occurredAt,
  };
}

/** A status change as listStatusChanges reads it. */
export type StatusChangeRow = {
  task_id: string;
  old_value_json: string | null;
  new_value_json: string | null;
  at: string;
};

export function statusChangeFromRow(row: StatusChangeRow): StatusChange {
  return {
    taskId: row.task_id,
    from: jsonScalar(row.old_value_json) as string | null,
    to: jsonScalar(row.new_value_json) as string,
    at: row.at,
  };
}

/** A task as the flow metrics read it; its creation time in UTC. */
export function metricsTaskFromRow(row: { id: string; status: string; created_at: string }): MetricsTask {
  return { id: row.id, status: row.status, createdAt: utc(row.created_at) };
}
