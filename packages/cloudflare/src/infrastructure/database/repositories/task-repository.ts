import type { TaskEvent } from "@projectflare/core/domain/task-history";
import { taskKeyOf } from "@projectflare/core/domain/project";
import type { Task, TaskStatusDefinition } from "@projectflare/core/domain/task";
import type { TaskRepository, TaskUseCasePorts } from "@projectflare/core/ports/tasks";
import { type Insertable, sql as sqlQuery } from "kysely";
import { type Database, database, hasDatabase, sqlList, sqlNow, type SqlDatabase } from "../database";
import type { Env } from "../../cloudflare/env";
import { insertTaskOutbox } from "./outbox-repository";

type TaskRow = Omit<Task, "tags"> & {
  tags_json?: string | null;
  project_key?: string | null;
};

export function createTaskUseCasePorts(env: Env): TaskUseCasePorts {
  return {
    ids: {
      create: () => crypto.randomUUID(),
    },
    clock: {
      now: () => new Date().toISOString(),
    },
    tasks: createD1TaskRepository(env),
  };
}

export function createD1TaskRepository(env: Env): TaskRepository {
  const sql = () => database(env);
  const tasks = () =>
    sql()
      .db.selectFrom("tasks as t")
      .leftJoin("users as u", "u.id", "t.assignee_user_id")
      .leftJoin("task_categories as c", "c.id", "t.category_id")
      .leftJoin("task_milestones as m", "m.id", "t.milestone_id")
      .leftJoin("task_statuses as s", (join) =>
        join.onRef("s.project_id", "=", "t.project_id").onRef("s.id", "=", "t.status"),
      )
      .leftJoin("projects as p", "p.id", "t.project_id")
      .selectAll("t")
      .select([
        "p.key as project_key",
        "u.name as assignee_name",
        "c.name as category_name",
        "c.color as category_color",
        "m.name as milestone_name",
        "m.due_on as milestone_due_on",
        "s.name as status_name",
        "s.color as status_color",
        "s.position as status_position",
        "s.is_done as status_is_done",
        "s.is_archived as status_is_archived",
      ]);

  return {
    listByProjectId: async (projectId) => {
      if (!hasDatabase(env)) return [];

      const results = (await tasks()
        .where("t.project_id", "=", projectId)
        .orderBy(sqlQuery`COALESCE(s.position, 999)`, "asc")
        .orderBy(sqlQuery`COALESCE(t.due_on, '9999-12-31')`, "asc")
        .orderBy("t.created_at", "asc")
        .orderBy("t.id", "asc")
        .execute()) as TaskRow[];

      return results.map(taskFromRow);
    },
    listByProjectIds: async (projectIds, filter) => {
      if (!hasDatabase(env) || !projectIds.length) return [];
      let query = tasks().where("t.project_id", "in", sqlList(sql().dialect, projectIds));
      if (filter.assigneeUserId) query = query.where("t.assignee_user_id", "=", filter.assigneeUserId);
      // A status that is no longer defined counts as open, as on the board.
      if (filter.openOnly) query = query.where((eb) => eb.or([eb("s.is_done", "is", null), eb("s.is_done", "=", 0)]));
      const results = (await query
        .orderBy(sqlQuery`COALESCE(t.due_on, '9999-12-31')`, "asc")
        .orderBy("t.project_id", "asc")
        .orderBy(sqlQuery`COALESCE(s.position, 999)`, "asc")
        .orderBy("t.created_at", "asc")
        .orderBy("t.id", "asc")
        .limit(filter.limit)
        .execute()) as TaskRow[];
      return results.map(taskFromRow);
    },
    figuresByProject: async (projectIds, today) => {
      if (!hasDatabase(env) || !projectIds.length) return [];
      const rows = await database(env)
        .db.selectFrom("tasks as t")
        .leftJoin("task_statuses as s", (join) =>
          join.onRef("s.project_id", "=", "t.project_id").onRef("s.id", "=", "t.status"),
        )
        .select((eb) => [
          "t.project_id",
          eb.fn.countAll<number>().as("open"),
          // due_on may carry a time ("2026-12-23T00:00:00Z"): its day decides.
          eb.fn
            .sum<number>(
              sqlQuery`CASE WHEN t.due_on IS NOT NULL AND substr(t.due_on, 1, 10) < ${today} THEN 1 ELSE 0 END`,
            )
            .as("overdue"),
        ])
        .where("t.project_id", "in", sqlList(sql().dialect, projectIds))
        // A status that is no longer defined counts as open, as on the board.
        .where((eb) => eb.or([eb("s.is_done", "is", null), eb("s.is_done", "=", 0)]))
        .groupBy("t.project_id")
        .execute();
      return rows.map((row) => ({
        projectId: row.project_id,
        open: Number(row.open),
        overdue: Number(row.overdue ?? 0),
      }));
    },
    findById: async (id) => {
      if (!hasDatabase(env)) return null;
      const row = (await tasks().where("t.id", "=", id).executeTakeFirst()) as TaskRow | undefined;
      return row ? taskFromRow(row) : null;
    },
    findByKey: async (workspaceId, key, number) => {
      if (!hasDatabase(env)) return null;
      const row = (await tasks()
        .where("p.workspace_id", "=", workspaceId)
        .where("p.key", "=", key)
        .where("t.number", "=", number)
        .executeTakeFirst()) as TaskRow | undefined;
      return row ? taskFromRow(row) : null;
    },
    create: async (task, events = [], guard = {}) => {
      if (!hasDatabase(env)) return true;

      const { db, batch, dialect } = sql();
      const insert = numberedTaskInsert(db, {
        id: task.id,
        project_id: task.project_id,
        title: task.title,
        description: task.description,
        status: task.status,
        priority: task.priority,
        assignee_user_id: task.assignee_user_id,
        starts_on: task.starts_on,
        due_on: task.due_on,
        progress: task.progress,
        parent_task_id: task.parent_task_id,
        category_id: task.category_id,
        milestone_id: task.milestone_id,
        tags_json: JSON.stringify(task.tags),
        source: task.source,
        external_url: task.external_url,
        github_issue_url: task.github_issue_url,
        backlog_issue_url: task.backlog_issue_url,
        completed_at: task.completed_at ?? null,
      });
      const tree =
        guard.treeVersion === undefined
          ? []
          : [treeGuard(db, dialect, guard.treeVersion).where("id", "=", task.project_id)];
      try {
        // The change, its history and the work that follows it (automations, notifications): all or none.
        await batch([...tree, ...insert, ...insertTaskEvents(db, events), ...insertTaskOutbox(db, events)]);
        return true;
      } catch (failure) {
        if (guard.treeVersion === undefined) throw failure;
        const project = await db
          .selectFrom("projects")
          .select("task_tree_version")
          .where("id", "=", task.project_id)
          .executeTakeFirst();
        if (project && Number(project.task_tree_version) === guard.treeVersion) throw failure;
        return false;
      }
    },
    update: async (id, patch, events, guard) => {
      if (!hasDatabase(env)) return true;

      const { db, batch, dialect } = sql();
      const { tags, completed_at, ...fields } = patch;
      const update = db
        .updateTable("tasks")
        .set((eb) => ({
          // Only the fields that change: whatever another write gave the others stays.
          ...fields,
          ...(tags === undefined ? {} : { tags_json: JSON.stringify(tags) }),
          // completed_at only changes when the patch says so.
          ...(completed_at === undefined ? {} : { completed_at: completed_at ?? null }),
          updated_at: sqlNow(),
          version: eb
            .case()
            .when("version", "=", guard.version)
            .then(eb("version", "+", 1))
            .else(failingValue(dialect))
            .end(),
        }))
        .where("id", "=", id);
      const tree =
        guard.treeVersion === undefined
          ? []
          : [
              treeGuard(db, dialect, guard.treeVersion).where(
                "id",
                "=",
                db.selectFrom("tasks").select("project_id").where("id", "=", id),
              ),
            ];
      try {
        // A guard that does not hold fails its statement, which rolls back the whole batch: no event without its change.
        await batch([...tree, update, ...insertTaskEvents(db, events), ...insertTaskOutbox(db, events)]);
        return true;
      } catch (failure) {
        const current = await db
          .selectFrom("tasks as t")
          .innerJoin("projects as p", "p.id", "t.project_id")
          .select(["t.version", "p.task_tree_version"])
          .where("t.id", "=", id)
          .executeTakeFirst();
        if (!current) return false;
        const moved =
          Number(current.version) !== guard.version ||
          (guard.treeVersion !== undefined && Number(current.task_tree_version) !== guard.treeVersion);
        if (moved) return false;
        throw failure;
      }
    },
    treeVersion: async (projectId) => {
      if (!hasDatabase(env)) return 0;
      const row = await sql()
        .db.selectFrom("projects")
        .select("task_tree_version")
        .where("id", "=", projectId)
        .executeTakeFirst();
      return Number(row?.task_tree_version ?? 0);
    },
    taxonomyBelongsToProject: async (kind, id, projectId) => {
      if (!hasDatabase(env)) return true;
      const table = kind === "category" ? "task_categories" : "task_milestones";
      const row = await sql()
        .db.selectFrom(table)
        .select(sqlQuery<number>`1`.as("found"))
        .where("id", "=", id)
        .where("project_id", "=", projectId)
        .executeTakeFirst();
      return Boolean(row);
    },
    listStatuses: async (projectId) => {
      if (!hasDatabase(env)) return [];
      return (await sql()
        .db.selectFrom("task_statuses")
        .select(["id", "project_id", "name", "color", "position", "is_done", "is_archived", "created_at", "updated_at"])
        .where("project_id", "=", projectId)
        .orderBy("position", "asc")
        .orderBy("created_at", "asc")
        .orderBy("id", "asc")
        .execute()) as TaskStatusDefinition[];
    },
    createStatus: async (status) => {
      if (!hasDatabase(env)) return;
      await sql()
        .db.insertInto("task_statuses")
        .values({
          id: status.id,
          project_id: status.project_id,
          name: status.name,
          color: status.color,
          position: status.position,
          is_done: status.is_done,
          is_archived: status.is_archived,
        })
        .execute();
    },
    updateStatus: async (projectId, statusId, patch) => {
      if (!hasDatabase(env)) return;
      await sql()
        .db.updateTable("task_statuses")
        .set({
          name: patch.name,
          color: patch.color,
          position: patch.position,
          is_done: patch.is_done,
          is_archived: patch.is_archived,
          updated_at: sqlNow(),
        })
        .where("project_id", "=", projectId)
        .where("id", "=", statusId)
        .execute();
    },
  };
}

function taskFromRow({ project_key, tags_json, ...row }: TaskRow): Task {
  return {
    ...row,
    tags: parseTags(tags_json),
    task_key: taskKeyOf(project_key, row.number),
  };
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

/**
 * A new task with the next number of its project: the two queries to run, in this order, in one batch. The project's
 * counter is bumped and read in one transaction: a D1 batch runs alone, and on Postgres the UPDATE locks the
 * project's row until the commit, so two tasks created at once never get the same number.
 */
export function numberedTaskInsert(db: SqlDatabase["db"], values: Omit<Insertable<Database["tasks"]>, "number">) {
  return [
    db
      .updateTable("projects")
      .set((eb) => ({ last_task_number: eb("last_task_number", "+", 1) }))
      .where("id", "=", values.project_id),
    db.insertInto("tasks").values((eb) => ({
      ...values,
      number: eb.selectFrom("projects").select("last_task_number").where("id", "=", values.project_id),
    })),
  ];
}

/**
 * A value that fails the statement when it is read (and so rolls back its batch): the `else` of a guard. Both
 * dialects evaluate CASE lazily; the column reference keeps PostgreSQL from folding it when planning.
 */
function failingValue(dialect: SqlDatabase["dialect"]) {
  return dialect === "postgres"
    ? sqlQuery<number>`CAST(CAST(id AS text) || ' write conflict' AS integer)`
    : sqlQuery<number>`json('write conflict')`;
}

/** Raises the project's task tree version if it is still `expected`; fails the batch if it is not. */
function treeGuard(db: SqlDatabase["db"], dialect: SqlDatabase["dialect"], expected: number) {
  return db.updateTable("projects").set((eb) => ({
    task_tree_version: eb
      .case()
      .when("task_tree_version", "=", expected)
      .then(eb("task_tree_version", "+", 1))
      .else(failingValue(dialect))
      .end(),
  }));
}

/** History rows, written in the same batch (transaction) as the change they describe. */
export function insertTaskEvents(db: SqlDatabase["db"], events: TaskEvent[]) {
  return events.map((event) =>
    db.insertInto("task_events").values({
      id: event.id,
      task_id: event.task_id,
      project_id: event.project_id,
      field: event.field,
      old_value_json: JSON.stringify(event.old_value ?? null),
      new_value_json: JSON.stringify(event.new_value ?? null),
      actor_user_id: event.actor_user_id,
      actor_type: event.actor_type,
      source: event.source,
      operation_id: event.operation_id,
      automation_depth: event.automation_depth,
      occurred_at: event.occurred_at,
    }),
  );
}
