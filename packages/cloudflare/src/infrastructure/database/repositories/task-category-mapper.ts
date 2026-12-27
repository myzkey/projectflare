/**
 * A task category's rows and core's TaskCategory entity, both ways, for D1 and PostgreSQL alike (the same columns):
 * the one place that knows `task_categories`' columns (snake_case; the list's count as a number PostgreSQL may give
 * as text). Every write of a name writes its `name_key` too: core's `nameKey`, which the database only keeps unique
 * per project (it never works it out itself).
 */
import { nameKey } from "@projectflare/core/domain/names";
import type { TaskCategory } from "@projectflare/core/domain/task-category";
import type { TaskCategoryUpdatePatch } from "@projectflare/core/ports/task-categories";
import type { Insertable, Updateable } from "kysely";
import { type Database, sqlTimestamp } from "../database";

type TaskCategoryColumns = Database["task_categories"];

/** A category as a read gives it; the list adds its tasks counted. */
export type TaskCategoryRow = {
  id: string;
  project_id: string;
  name: string;
  color: string;
  created_at: string;
  updated_at: string;
  task_count?: number | string | null;
};

export function taskCategoryFromRow(row: TaskCategoryRow): TaskCategory {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    color: row.color,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.task_count === undefined ? {} : { taskCount: Number(row.task_count ?? 0) }),
  };
}

/** A new category's columns. */
export function taskCategoryToRow(category: TaskCategory): Insertable<TaskCategoryColumns> {
  return {
    id: category.id,
    project_id: category.projectId,
    name: category.name,
    name_key: nameKey(category.name),
    color: category.color,
    created_at: sqlTimestamp(category.createdAt),
    updated_at: sqlTimestamp(category.updatedAt),
  };
}

/** The columns an update writes. */
export function taskCategoryPatchToRow(patch: TaskCategoryUpdatePatch): Updateable<TaskCategoryColumns> {
  return {
    name: patch.name,
    name_key: nameKey(patch.name),
    color: patch.color,
    updated_at: sqlTimestamp(patch.updatedAt),
  };
}
