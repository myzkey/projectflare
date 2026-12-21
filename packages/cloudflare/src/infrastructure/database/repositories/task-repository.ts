import type { TaskEvent } from "../../../../../core/src/domain/task-history";
import type { Task, TaskStatusDefinition } from "../../../../../core/src/domain/task";
import type { TaskRepository, TaskUpdatePatch, TaskUseCasePorts } from "../../../../../core/src/ports/tasks";
import { sql as sqlQuery } from "kysely";
import { database, hasDatabase, sqlNow, type SqlDatabase } from "../database";
import type { Env } from "../../cloudflare/env";

type TaskRow = Omit<Task, "tags"> & {
  tags_json?: string | null;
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
      .selectAll("t")
      .select([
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
      let query = tasks().where("t.project_id", "in", projectIds);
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
    findById: async (id) => {
      if (!hasDatabase(env)) return null;
      const row = (await tasks().where("t.id", "=", id).executeTakeFirst()) as TaskRow | undefined;
      return row ? taskFromRow(row) : null;
    },
    create: async (task, events = []) => {
      if (!hasDatabase(env)) return;

      const { db, batch } = sql();
      const insert = db.insertInto("tasks").values({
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
      await batch([insert, ...insertTaskEvents(db, events)]);
    },
    update: async (id, patch: TaskUpdatePatch, events = []) => {
      if (!hasDatabase(env)) return;

      const { db, batch } = sql();
      const update = db
        .updateTable("tasks")
        .set({
          title: patch.title,
          description: patch.description,
          status: patch.status,
          priority: patch.priority,
          assignee_user_id: patch.assignee_user_id,
          starts_on: patch.starts_on,
          due_on: patch.due_on,
          progress: patch.progress,
          parent_task_id: patch.parent_task_id,
          category_id: patch.category_id,
          milestone_id: patch.milestone_id,
          tags_json: JSON.stringify(patch.tags),
          // completed_at only changes when the patch says so.
          ...(patch.completed_at === undefined ? {} : { completed_at: patch.completed_at ?? null }),
          updated_at: sqlNow(),
        })
        .where("id", "=", id);
      await batch([update, ...insertTaskEvents(db, events)]);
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

function taskFromRow(row: TaskRow): Task {
  return {
    ...row,
    tags: parseTags(row.tags_json),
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
