import type { CalendarDate, Name } from "@projectflare/core/domain/values";
import { database, hasDatabase, sqlTimestamp } from "../database";
import type { Env } from "../../cloudflare/env";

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
