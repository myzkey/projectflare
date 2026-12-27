import type { CalendarDate, Name } from "@projectflare/core/domain/values";
import type { TaskReferences } from "@projectflare/core/ports/task-flow";
import { database, hasDatabase, sqlList, sqlTimestamp } from "../database";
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
  if (!hasDatabase(env) || !taskIds.length) return new Map<string, string>();
  const { db, dialect } = database(env);
  const rows = await db
    .selectFrom("tasks")
    .select(["id", "project_id"])
    .where("id", "in", sqlList(dialect, taskIds))
    .execute();
  return new Map(rows.map((row) => [row.id, row.project_id]));
}

async function taskProjectId(env: Env, taskId: string) {
  if (!hasDatabase(env)) return null;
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
  if (!hasDatabase(env)) return [];
  return database(env)
    .db.selectFrom(table)
    .select(["id", "name"])
    .where("project_id", "=", projectId)
    .orderBy("name")
    .execute();
}

/**
 * The id of the project's category named exactly `name`, inserted if there is none. Insert-or-get in one statement
 * each (ON CONFLICT on the (project_id, name) unique key): a request that makes the same name at the same time gets
 * the row the first one wrote instead of a constraint error.
 */
export async function resolveTaskCategoryId(
  env: Env,
  projectId: string,
  name: Name,
  now: string,
): Promise<string | null> {
  if (!hasDatabase(env)) return null;
  const { db } = database(env);
  await db
    .insertInto("task_categories")
    .values({
      id: crypto.randomUUID(),
      project_id: projectId,
      name,
      created_at: sqlTimestamp(now),
      updated_at: sqlTimestamp(now),
    })
    .onConflict((conflict) => conflict.columns(["project_id", "name"]).doNothing())
    .execute();
  const row = await db
    .selectFrom("task_categories")
    .select("id")
    .where("project_id", "=", projectId)
    .where("name", "=", name)
    .executeTakeFirstOrThrow();
  return row.id;
}

/** The same for a milestone; the due date is only written to one that is inserted. */
export async function resolveTaskMilestoneId(
  env: Env,
  projectId: string,
  name: Name,
  dueOn: CalendarDate | null,
  now: string,
): Promise<string | null> {
  if (!hasDatabase(env)) return null;
  const { db } = database(env);
  await db
    .insertInto("task_milestones")
    .values({
      id: crypto.randomUUID(),
      project_id: projectId,
      name,
      due_on: dueOn,
      created_at: sqlTimestamp(now),
      updated_at: sqlTimestamp(now),
    })
    .onConflict((conflict) => conflict.columns(["project_id", "name"]).doNothing())
    .execute();
  const row = await db
    .selectFrom("task_milestones")
    .select("id")
    .where("project_id", "=", projectId)
    .where("name", "=", name)
    .executeTakeFirstOrThrow();
  return row.id;
}
