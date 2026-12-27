import type { CalendarDate, Name } from "@projectflare/core/domain/values";
import type { TaskReferences } from "@projectflare/core/ports/task-flow";
import { defaultCategoryColor } from "@projectflare/core/domain/task-category";
import { sql } from "kysely";
import { database, sqlList } from "../database";
import { milestoneToRow } from "./milestone-mapper";
import { taskCategoryToRow } from "./task-category-mapper";
import type { Env } from "../../cloudflare/env";

/**
 * The task flows' lookups (`TaskReferences`): a task's project, the project's categories and milestones, made by name
 * when missing; and the projects of several tasks at once (a bulk change checks they are all the project's).
 */
export function createTaskReferencePorts(
  env: Env,
): TaskReferences & { projectsOfTasks(taskIds: string[]): Promise<Map<string, string>> } {
  return {
    projectOfTask: (taskId) => taskProjectId(env, taskId),
    projectsOfTasks: (taskIds) => taskProjectIds(env, taskIds),
    categories: (projectId) => listTaskReferences(env, "task_categories", projectId),
    milestones: (projectId) => listTaskReferences(env, "task_milestones", projectId),
    categoryIdByName: (projectId, name, now) => resolveTaskCategoryId(env, projectId, name, now),
    milestoneIdByName: (projectId, name, dueOn, now) => resolveTaskMilestoneId(env, projectId, name, dueOn, now),
  };
}

/** The project of each task that exists, by task id. */
export async function taskProjectIds(env: Env, taskIds: string[]) {
  if (!taskIds.length) return new Map<string, string>();
  const { db, dialect } = database(env);
  const rows = await db
    .selectFrom("tasks")
    .select(["id", "project_id"])
    .where("id", "in", sqlList(dialect, taskIds))
    .execute();
  return new Map(rows.map((row) => [row.id, row.project_id]));
}

async function taskProjectId(env: Env, taskId: string) {
  const row = await database(env)
    .db.selectFrom("tasks")
    .select("project_id")
    .where("id", "=", taskId)
    .executeTakeFirst();
  return row?.project_id ?? null;
}

/**
 * Finds or makes the categories and milestones a task names. Plain persistence: which one a name means, and the
 * name and due date themselves, were decided by the use case (task-flow.ts, import-tasks.ts) before they reach here.
 */

/** The project's categories or milestones, ids and names only. */
export async function listTaskReferences(
  env: Env,
  table: "task_categories" | "task_milestones",
  projectId: string,
): Promise<{ id: string; name: string }[]> {
  return database(env)
    .db.selectFrom(table)
    .select(["id", "name"])
    .where("project_id", "=", projectId)
    .orderBy("name")
    .execute();
}

/**
 * The id of the project's category whose name has the key of `name` (core's `nameKey`: case and surrounding spaces
 * aside), inserted under `name` if there is none. Insert-or-get: the insert does nothing on a conflict with the
 * (project_id, name_key) or (project_id, name) unique key, and the read that follows gets the row that won, so a
 * request that makes "design" while another makes "Design" gets that one instead of a second category or an error.
 * A row from before name_key (left NULL by migration 0038 for names SQL cannot fold, docs/architecture.md) is found
 * by its exact name.
 */
export async function resolveTaskCategoryId(
  env: Env,
  projectId: string,
  name: Name,
  now: string,
): Promise<string | null> {
  const row = taskCategoryToRow({
    id: crypto.randomUUID(),
    projectId,
    name,
    color: defaultCategoryColor,
    createdAt: now,
    updatedAt: now,
  });
  return insertOrGet(env, "task_categories", row);
}

/** The same for a milestone; the due date is only written to one that is inserted. */
export async function resolveTaskMilestoneId(
  env: Env,
  projectId: string,
  name: Name,
  dueOn: CalendarDate | null,
  now: string,
): Promise<string | null> {
  const row = milestoneToRow({ id: crypto.randomUUID(), projectId, name, dueOn, createdAt: now, updatedAt: now });
  return insertOrGet(env, "task_milestones", row);
}

async function insertOrGet(
  env: Env,
  table: "task_categories" | "task_milestones",
  row: { project_id: string; name: string; name_key?: string | null } & Record<string, unknown>,
): Promise<string> {
  const { db } = database(env);
  await db
    .insertInto(table)
    .values(row as never)
    .onConflict((conflict) => conflict.doNothing())
    .execute();
  const found = await db
    .selectFrom(table)
    .select("id")
    .where("project_id", "=", row.project_id)
    .where((eb) => eb.or([eb("name_key", "=", row.name_key ?? null), eb("name", "=", row.name)]))
    // The one with the key first; a row from before name_key only by its exact name.
    .orderBy(sql`CASE WHEN name_key IS NULL THEN 1 ELSE 0 END`)
    .executeTakeFirstOrThrow();
  return found.id;
}
