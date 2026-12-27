/**
 * A task's comments and dependencies: their rows and core's TaskComment / TaskDependency entities, both ways, for D1
 * and PostgreSQL alike (the same columns): the one place that knows `task_comments`' and `task_dependencies`' columns.
 */
import type { TaskComment, TaskDependency } from "@projectflare/core/domain/task-collaboration";
import type { Insertable } from "kysely";
import { type Database, sqlTimestamp } from "../database";

/** A comment as a read gives it: its columns, and its author's name joined with it. */
export type TaskCommentRow = {
  id: string;
  task_id: string;
  author_user_id: string | null;
  author_name?: string | null;
  body: string;
  created_at: string;
  updated_at: string;
  external_id?: string | null;
};

/** A dependency as a read gives it: its columns, and the two tasks' titles joined with it. */
export type TaskDependencyRow = {
  task_id: string;
  depends_on_task_id: string;
  task_title?: string | null;
  depends_on_title?: string | null;
  created_at: string;
};

export function taskCommentFromRow(row: TaskCommentRow): TaskComment {
  return {
    id: row.id,
    taskId: row.task_id,
    authorUserId: row.author_user_id,
    ...(row.author_name === undefined ? {} : { authorName: row.author_name }),
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.external_id === undefined ? {} : { externalId: row.external_id }),
  };
}

/** A new comment's columns (a comment made here has no GitHub comment: `external_id` stays NULL). */
export function taskCommentToRow(comment: TaskComment): Insertable<Database["task_comments"]> {
  return {
    id: comment.id,
    task_id: comment.taskId,
    author_user_id: comment.authorUserId,
    body: comment.body,
    created_at: sqlTimestamp(comment.createdAt),
    updated_at: sqlTimestamp(comment.updatedAt),
  };
}

export function taskDependencyFromRow(row: TaskDependencyRow): TaskDependency {
  return {
    taskId: row.task_id,
    dependsOnTaskId: row.depends_on_task_id,
    ...(row.task_title === undefined || row.task_title === null ? {} : { taskTitle: row.task_title }),
    ...(row.depends_on_title === undefined || row.depends_on_title === null
      ? {}
      : { dependsOnTitle: row.depends_on_title }),
    createdAt: row.created_at,
  };
}

export function taskDependencyToRow(dependency: TaskDependency): Insertable<Database["task_dependencies"]> {
  return {
    task_id: dependency.taskId,
    depends_on_task_id: dependency.dependsOnTaskId,
    created_at: sqlTimestamp(dependency.createdAt),
  };
}
