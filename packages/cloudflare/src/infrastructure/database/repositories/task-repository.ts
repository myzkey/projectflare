import type { TaskEvent } from "@projectflare/core/domain/task-history";
import { taskKeyOf } from "@projectflare/core/domain/project";
import type { Task, TaskStatusDefinition } from "@projectflare/core/domain/task";
import type { TaskRepository, TaskUseCasePorts } from "@projectflare/core/ports/tasks";
import { type Insertable, sql as sqlQuery } from "kysely";
import { type Database, database, hasDatabase, sqlList, sqlTimestamp, type SqlDatabase } from "../database";
import type { Env } from "../../cloudflare/env";
import { insertTaskOutbox } from "./outbox-repository";
import { taskSortDefaults } from "@projectflare/core/domain/task-query";
import { containsPattern } from "../text-match";
import { openTaskCondition } from "../open-task";
import { maxTasksPerProject, taskDescriptionExcerptLength } from "@projectflare/core/domain/task-input";
import { systemClock } from "../../clock";

type TaskRow = Omit<Task, "tags"> & {
  tags_json?: string | null;
  project_key?: string | null;
};

export function createTaskUseCasePorts(env: Env): TaskUseCasePorts {
  return {
    ids: {
      create: () => crypto.randomUUID(),
    },
    clock: systemClock,
    tasks: createD1TaskRepository(env),
  };
}

/** Every column of a task but its description, which can be long: lists across projects show none. */
const columnsButDescription = [
  "t.id",
  "t.project_id",
  "t.title",
  "t.status",
  "t.priority",
  "t.assignee_user_id",
  "t.category_id",
  "t.milestone_id",
  "t.starts_on",
  "t.due_on",
  "t.progress",
  "t.parent_task_id",
  "t.tags_json",
  "t.source",
  "t.external_url",
  "t.github_issue_url",
  "t.backlog_issue_url",
  "t.created_at",
  "t.updated_at",
  "t.completed_at",
  "t.number",
  "t.version",
] as const;

export function createD1TaskRepository(env: Env): TaskRepository {
  const sql = () => database(env);
  const joined = () =>
    sql()
      .db.selectFrom("tasks as t")
      .leftJoin("users as u", "u.id", "t.assignee_user_id")
      .leftJoin("task_categories as c", "c.id", "t.category_id")
      .leftJoin("task_milestones as m", "m.id", "t.milestone_id")
      .leftJoin("task_statuses as s", (join) =>
        join.onRef("s.project_id", "=", "t.project_id").onRef("s.id", "=", "t.status"),
      )
      .leftJoin("projects as p", "p.id", "t.project_id")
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
  const tasks = () => joined().selectAll("t");
  /** A task's text, in lower case as `containsPattern` compares it (A–Z only, on both databases). */
  const folded = (column: "t.title" | "t.description") =>
    sql().dialect === "postgres"
      ? sqlQuery<string>`lower(COALESCE(${sqlQuery.ref(column)}, '') COLLATE "C")`
      : sqlQuery<string>`lower(COALESCE(${sqlQuery.ref(column)}, ''))`;

  // The list's order, a task without a status place or a due date sorting by core's `taskSortDefaults`: the same
  // values a cursor carries. Inlined as literals, so the ORDER BY and the cursor's comparison read alike.
  const statusPositionOrder = sqlQuery`COALESCE(s.position, ${sqlQuery.lit(taskSortDefaults.statusPosition)})`;
  const dueOnOrder = sqlQuery`COALESCE(t.due_on, ${sqlQuery.lit(taskSortDefaults.dueOn)})`;

  return {
    listByProjectId: async (projectId) => {
      if (!hasDatabase(env)) return [];

      // Without descriptions (up to 100,000 characters each): their start only. A task's own read has the whole.
      const results = (await joined()
        .select(columnsButDescription)
        .select(sqlQuery<null>`NULL`.as("description"))
        .select(
          sqlQuery<string | null>`substr(t.description, 1, ${sqlQuery.lit(taskDescriptionExcerptLength)})`.as(
            "description_excerpt",
          ),
        )
        .where("t.project_id", "=", projectId)
        .orderBy(statusPositionOrder, "asc")
        .orderBy(dueOnOrder, "asc")
        .orderBy("t.created_at", "asc")
        .orderBy("t.id", "asc")
        .limit(maxTasksPerProject)
        .execute()) as TaskRow[];

      return results.map(taskFromRow);
    },
    search: async (projectId, search) => {
      if (!hasDatabase(env)) return [];
      let query = tasks().where("t.project_id", "=", projectId);
      if (search.query) {
        const pattern = containsPattern(search.query);
        query = query.where(
          sqlQuery<boolean>`(${folded("t.title")} LIKE ${pattern} ESCAPE '\\' OR ${folded("t.description")} LIKE ${pattern} ESCAPE '\\')`,
        );
      }
      if (search.status) query = query.where("t.status", "=", search.status);
      if (search.assigneeUserId) query = query.where("t.assignee_user_id", "=", search.assigneeUserId);
      if (search.dueBefore) query = query.where("t.due_on", "is not", null).where("t.due_on", "<=", search.dueBefore);
      if (search.after) {
        const { statusPosition, dueOn, createdAt, id } = search.after;
        query = query.where(
          sqlQuery<boolean>`(${statusPositionOrder}, ${dueOnOrder}, t.created_at, t.id) > (${statusPosition}, ${dueOn}, ${createdAt}, ${id})`,
        );
      }
      const results = (await query
        .orderBy(statusPositionOrder, "asc")
        .orderBy(dueOnOrder, "asc")
        .orderBy("t.created_at", "asc")
        .orderBy("t.id", "asc")
        .limit(search.limit)
        .execute()) as TaskRow[];
      return results.map(taskFromRow);
    },
    listByProjectIds: async (projectIds, filter) => {
      if (!hasDatabase(env) || !projectIds.length) return [];
      let query = joined()
        .select(columnsButDescription)
        .select(sqlQuery<null>`NULL`.as("description"))
        .where("t.project_id", "in", sqlList(sql().dialect, projectIds));
      if (filter.assigneeUserId) query = query.where("t.assignee_user_id", "=", filter.assigneeUserId);
      // Open as core `isOpenTask` says: a status that is no longer defined counts as open, as on the board.
      if (filter.openOnly) query = query.where(openTaskCondition);
      const results = (await query
        .orderBy(dueOnOrder, "asc")
        .orderBy("t.project_id", "asc")
        .orderBy(statusPositionOrder, "asc")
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
        // Open as core `isOpenTask` says: a status that is no longer defined counts as open, as on the board.
        .where(openTaskCondition)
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
    count: async (projectId) => {
      if (!hasDatabase(env)) return 0;
      return taskCount(sql().db, projectId);
    },
    create: async (task, events = [], guard = {}) => {
      if (!hasDatabase(env)) return { ok: true };

      const { db, batch, dialect } = sql();
      const insert = numberedTaskInsert(db, dialect, {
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
        created_at: sqlTimestamp(task.created_at),
        updated_at: sqlTimestamp(task.updated_at),
      });
      const tree =
        guard.treeVersion === undefined
          ? []
          : [treeGuard(db, dialect, guard.treeVersion).where("id", "=", task.project_id)];
      const run = guard.recurrenceRun ? [recurrenceRunCreated(db, dialect, guard.recurrenceRun, task.id)] : [];
      try {
        // The change, its history and the work that follows it (automations, notifications): all or none.
        await batch([...tree, ...insert, ...insertTaskEvents(db, events), ...insertTaskOutbox(db, events), ...run]);
        return { ok: true };
      } catch (failure) {
        if ((await taskCount(db, task.project_id)) >= maxTasksPerProject) return { ok: false, reason: "limit" };
        if (guard.treeVersion === undefined) throw failure;
        const project = await db
          .selectFrom("projects")
          .select("task_tree_version")
          .where("id", "=", task.project_id)
          .executeTakeFirst();
        if (project && Number(project.task_tree_version) === guard.treeVersion) throw failure;
        return { ok: false, reason: "tree_moved" };
      }
    },
    update: async (id, patch, events, guard) => {
      if (!hasDatabase(env)) return true;

      const { db, batch, dialect } = sql();
      const { tags, completed_at, updated_at, ...fields } = patch;
      const update = db
        .updateTable("tasks")
        .set((eb) => ({
          // Only the fields that change: whatever another write gave the others stays.
          ...fields,
          ...(tags === undefined ? {} : { tags_json: JSON.stringify(tags) }),
          // completed_at only changes when the patch says so.
          ...(completed_at === undefined ? {} : { completed_at: completed_at ?? null }),
          updated_at: sqlTimestamp(updated_at),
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
          created_at: sqlTimestamp(status.created_at),
          updated_at: sqlTimestamp(status.updated_at),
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
          updated_at: sqlTimestamp(patch.updated_at),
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
 *
 * The bump also fails the batch when the project already holds `maxTasksPerProject` tasks. Tasks are only ever
 * added with a number, so a counter below the limit proves there is room without counting (CASE is evaluated
 * lazily); past it the tasks are counted. The caller tells that failure apart by counting (taskCount) and answers
 * `{ ok: false, reason: "limit" }`, so the domain error is raised by the use case.
 */
export function numberedTaskInsert(
  db: SqlDatabase["db"],
  dialect: SqlDatabase["dialect"],
  values: Omit<Insertable<Database["tasks"]>, "number">,
) {
  const count = db
    .selectFrom("tasks")
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .where("project_id", "=", values.project_id);
  return [
    db
      .updateTable("projects")
      .set((eb) => ({
        last_task_number: eb
          .case()
          .when("last_task_number", "<", maxTasksPerProject)
          .then(eb("last_task_number", "+", 1))
          .when(count, "<", maxTasksPerProject)
          .then(eb("last_task_number", "+", 1))
          .else(failingValue(dialect))
          .end(),
      }))
      .where("id", "=", values.project_id),
    db.insertInto("tasks").values((eb) => ({
      ...values,
      number: eb.selectFrom("projects").select("last_task_number").where("id", "=", values.project_id),
    })),
  ];
}

/** How many tasks the project holds: `maxTasksPerProject` or more is why a new task's batch failed, if it did. */
async function taskCount(db: SqlDatabase["db"], projectId: string) {
  const row = await db
    .selectFrom("tasks")
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .where("project_id", "=", projectId)
    .executeTakeFirst();
  return Number(row?.count ?? 0);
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

/** The same for a text column (PostgreSQL wants both branches of the CASE to be text). */
function failingText(dialect: SqlDatabase["dialect"]) {
  return dialect === "postgres"
    ? sqlQuery<string>`CAST(CAST(CAST(id AS text) || ' write conflict' AS integer) AS text)`
    : sqlQuery<string>`json('write conflict')`;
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

/** Marks a recurrence run created with its task; fails the batch when the run is no longer running. */
function recurrenceRunCreated(
  db: SqlDatabase["db"],
  dialect: SqlDatabase["dialect"],
  run: { id: string; now: string },
  taskId: string,
) {
  return db
    .updateTable("task_recurrence_runs")
    .set((eb) => ({
      status: eb.case().when("status", "=", "running").then("created").else(failingText(dialect)).end(),
      task_id: taskId,
      error: null,
      updated_at: run.now,
    }))
    .where("id", "=", run.id);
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

/**
 * New tasks, in order, with their history and follow-up work, in one transaction (an import's chunk). Each takes
 * the project's next number, so the numbers follow the order given.
 */
export async function createTasksInOrder(
  env: Env,
  items: { task: Task; events: TaskEvent[] }[],
): Promise<{ ok: true } | { ok: false; reason: "limit" }> {
  if (!hasDatabase(env) || !items.length) return { ok: true };
  const { db, batch, dialect } = database(env);
  const statements = items.flatMap(({ task, events }) => [
    ...numberedTaskInsert(db, dialect, {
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
      created_at: sqlTimestamp(task.created_at),
      updated_at: sqlTimestamp(task.updated_at),
    }),
    ...insertTaskEvents(db, events),
    ...insertTaskOutbox(db, events),
  ]);
  try {
    await batch(statements);
    return { ok: true };
  } catch (failure) {
    const projectId = items[0]?.task.project_id;
    if (projectId && (await taskCount(db, projectId)) >= maxTasksPerProject) return { ok: false, reason: "limit" };
    throw failure;
  }
}
