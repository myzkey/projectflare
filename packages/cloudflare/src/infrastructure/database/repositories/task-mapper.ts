/**
 * A task's rows and core's Task entity, both ways, for D1 and PostgreSQL alike (the same columns): the one place
 * that knows the columns (snake_case, tags as JSON text, a status's flags as 0/1).
 */
import { taskKeyOf } from "@projectflare/core/domain/project";
import type { ReportSourceTask } from "@projectflare/core/domain/project-report";
import type { Task } from "@projectflare/core/domain/task";
import { type CalendarDate, storedValue } from "@projectflare/core/domain/values";
import type { TaskUpdatePatch } from "@projectflare/core/ports/tasks";
import type { Insertable, Updateable } from "kysely";
import { type Database, sqlTimestamp } from "../database";

type TaskColumns = Database["tasks"];

/**
 * A task as a read gives it: the task's columns, and what is joined with it (its project's key, its status, assignee,
 * category and milestone). A list without descriptions reads `description` as NULL and may add its start
 * (`description_excerpt`).
 */
export type TaskRow = {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  description_excerpt?: string | null;
  status: string;
  priority: string;
  assignee_user_id: string | null;
  category_id: string | null;
  milestone_id: string | null;
  starts_on: string | null;
  due_on: string | null;
  progress: number;
  parent_task_id: string | null;
  tags_json: string | null;
  source: string | null;
  external_url: string | null;
  github_issue_url: string | null;
  backlog_issue_url: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  number: number | null;
  version: number;
  project_key?: string | null;
  assignee_name?: string | null;
  category_name?: string | null;
  category_color?: string | null;
  milestone_name?: string | null;
  milestone_due_on?: string | null;
  status_name?: string | null;
  status_color?: string | null;
  status_position?: number | null;
  status_is_done?: number | boolean | null;
  status_is_archived?: number | boolean | null;
};

/** A 0/1 column (or a boolean) as a boolean; null (nothing joined) and undefined (not read) stay. */
function flag(value: number | boolean | null | undefined): boolean | null | undefined {
  return value === undefined || value === null ? value : Boolean(Number(value));
}

/** A number column as a number (PostgreSQL may give a bigint or numeric as text); null and undefined stay. */
function numberOf(value: number | string | null | undefined): number | null | undefined {
  return value === undefined || value === null ? value : Number(value);
}

/** The columns' values as Task fields; a field the read did not select stays undefined. */
export function taskFromRow(row: TaskRow): Task {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    description: row.description,
    ...(row.description_excerpt === undefined ? {} : { descriptionExcerpt: row.description_excerpt }),
    status: row.status,
    statusName: row.status_name,
    statusColor: row.status_color,
    statusPosition: numberOf(row.status_position),
    statusIsDone: flag(row.status_is_done),
    statusIsArchived: flag(row.status_is_archived),
    priority: row.priority as Task["priority"],
    assigneeUserId: row.assignee_user_id,
    assigneeName: row.assignee_name,
    parentTaskId: row.parent_task_id,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryColor: row.category_color,
    milestoneId: row.milestone_id,
    milestoneName: row.milestone_name,
    // Dates were checked when they were written (or kept as written before the rule): read back as they are.
    milestoneDueOn: row.milestone_due_on === undefined ? undefined : storedValue<CalendarDate>(row.milestone_due_on),
    tags: parseTags(row.tags_json),
    startsOn: storedValue<CalendarDate>(row.starts_on),
    dueOn: storedValue<CalendarDate>(row.due_on),
    progress: Number(row.progress),
    source: row.source,
    externalUrl: row.external_url,
    githubIssueUrl: row.github_issue_url,
    backlogIssueUrl: row.backlog_issue_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
    number: numberOf(row.number),
    version: Number(row.version),
    taskKey: taskKeyOf(row.project_key, row.number),
  };
}

/** A new task's columns (its number is the project's next, given where it is inserted). */
export function taskToRow(task: Task): Omit<Insertable<TaskColumns>, "number"> {
  return {
    id: task.id,
    project_id: task.projectId,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    assignee_user_id: task.assigneeUserId,
    starts_on: task.startsOn,
    due_on: task.dueOn,
    progress: task.progress,
    parent_task_id: task.parentTaskId,
    category_id: task.categoryId,
    milestone_id: task.milestoneId,
    tags_json: JSON.stringify(task.tags),
    source: task.source,
    external_url: task.externalUrl,
    github_issue_url: task.githubIssueUrl,
    backlog_issue_url: task.backlogIssueUrl,
    completed_at: task.completedAt ?? null,
    created_at: sqlTimestamp(task.createdAt),
    updated_at: sqlTimestamp(task.updatedAt),
  };
}

/** The columns an update writes: only the fields in the patch (`completedAt` only when it is given). */
export function taskPatchToRow(patch: Partial<TaskUpdatePatch> & { updatedAt: string }): Updateable<TaskColumns> {
  const columns: Updateable<TaskColumns> = {};
  if (patch.title !== undefined) columns.title = patch.title;
  if (patch.description !== undefined) columns.description = patch.description;
  if (patch.status !== undefined) columns.status = patch.status;
  if (patch.priority !== undefined) columns.priority = patch.priority;
  if (patch.assigneeUserId !== undefined) columns.assignee_user_id = patch.assigneeUserId;
  if (patch.startsOn !== undefined) columns.starts_on = patch.startsOn;
  if (patch.dueOn !== undefined) columns.due_on = patch.dueOn;
  if (patch.progress !== undefined) columns.progress = patch.progress;
  if (patch.parentTaskId !== undefined) columns.parent_task_id = patch.parentTaskId;
  if (patch.categoryId !== undefined) columns.category_id = patch.categoryId;
  if (patch.milestoneId !== undefined) columns.milestone_id = patch.milestoneId;
  if (patch.tags !== undefined) columns.tags_json = JSON.stringify(patch.tags);
  if (patch.completedAt !== undefined) columns.completed_at = patch.completedAt ?? null;
  columns.updated_at = sqlTimestamp(patch.updatedAt);
  return columns;
}

function parseTags(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

/** The columns a report reads of a task (listReportTasks). */
export type ReportTaskRow = {
  id: string;
  title: string;
  status: string;
  due_on: string | null;
  created_at: string;
  number: number | string | null;
  project_key: string | null;
  assignee_name: string | null;
};

/** A task as a report reads it: its fields as the whole task's read gives them. */
export function reportTaskFromRow(row: ReportTaskRow): ReportSourceTask {
  return {
    id: row.id,
    taskKey: taskKeyOf(row.project_key, numberOf(row.number)),
    title: row.title,
    status: row.status,
    assigneeName: row.assignee_name,
    dueOn: storedValue<CalendarDate>(row.due_on),
    createdAt: row.created_at,
  };
}
