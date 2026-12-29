/**
 * A task status's rows and core's TaskStatusDefinition entity, both ways, for D1 and PostgreSQL alike (the same
 * columns): the one place that knows `task_statuses`' columns (snake_case, its flags as 0/1).
 */
import type { NewTaskStatus, TaskStatusDefinition } from "@projectflare/core/domain/task";
import type { MetricsStatus } from "@projectflare/core/domain/task-metrics";
import type { TaskStatusUpdatePatch } from "@projectflare/core/ports/tasks";
import type { Insertable, Updateable } from "kysely";
import { type Database, sqlTimestamp } from "../database";

type TaskStatusColumns = Database["task_statuses"];

/** A status as a read gives it (PostgreSQL may give a flag or a number as text, D1 a flag as 0/1). */
export type TaskStatusRow = {
  id: string;
  project_id: string;
  name: string;
  color: string;
  position: number | string;
  is_done: number | string | boolean;
  is_archived: number | string | boolean;
  is_review: number | string | boolean;
  created_at: string;
  updated_at: string;
};

/** The columns listStatuses reads, in the order of TaskStatusRow. */
export const taskStatusColumns = [
  "id",
  "project_id",
  "name",
  "color",
  "position",
  "is_done",
  "is_archived",
  "is_review",
  "created_at",
  "updated_at",
] as const;

/** A 0/1 column (or a boolean) as a boolean. */
function flag(value: number | string | boolean): boolean {
  return Boolean(Number(value));
}

/** A flag as the column keeps it. */
function flagColumn(value: boolean): 0 | 1 {
  return value ? 1 : 0;
}

export function taskStatusFromRow(row: TaskStatusRow): TaskStatusDefinition {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    color: row.color,
    position: Number(row.position),
    isDone: flag(row.is_done),
    isArchived: flag(row.is_archived),
    isReview: flag(row.is_review),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** A new status's columns. */
export function taskStatusToRow(status: TaskStatusDefinition): Insertable<TaskStatusColumns> {
  return {
    id: status.id,
    project_id: status.projectId,
    name: status.name,
    color: status.color,
    position: status.position,
    is_done: flagColumn(status.isDone),
    is_archived: flagColumn(status.isArchived),
    is_review: flagColumn(status.isReview),
    created_at: sqlTimestamp(status.createdAt),
    updated_at: sqlTimestamp(status.updatedAt),
  };
}

/** A status a new project starts with, as columns of that project (written when the project is). */
export function newTaskStatusToRow(
  status: NewTaskStatus,
  projectId: string,
  createdAt: string,
): Insertable<TaskStatusColumns> {
  return taskStatusToRow({ ...status, projectId, createdAt, updatedAt: createdAt });
}

/** The columns a status update writes. */
export function taskStatusPatchToRow(patch: TaskStatusUpdatePatch): Updateable<TaskStatusColumns> {
  return {
    name: patch.name,
    color: patch.color,
    position: patch.position,
    is_done: flagColumn(patch.isDone),
    is_archived: flagColumn(patch.isArchived),
    is_review: flagColumn(patch.isReview),
    updated_at: sqlTimestamp(patch.updatedAt),
  };
}

/** A status as the flow metrics read it. */
export function metricsStatusFromRow(row: Pick<TaskStatusRow, "id" | "position" | "is_done">): MetricsStatus {
  return { id: row.id, position: Number(row.position), isDone: flag(row.is_done) };
}
