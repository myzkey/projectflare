import type { TaskEvent } from "@projectflare/core/domain/task-history";
import type { Task } from "@projectflare/core/domain/task";
import type { BulkTaskRepository, TaskRepository, TaskUseCasePorts } from "@projectflare/core/ports/tasks";
import { type Insertable, sql as sqlQuery } from "kysely";
import {
  codeUnitOrder,
  type Database,
  database,
  sqlIn,
  sqlList,
  sqlRowChunks,
  type SqlDatabase,
  taskProjectIdUnindexed,
} from "../database";
import type { Env } from "../../cloudflare/env";
import { insertTaskOutbox, insertTaskOutboxes } from "./outbox-repository";
import { compareTasksInBoardOrder, taskSortDefaults } from "@projectflare/core/domain/task-query";
import { containsPattern } from "../text-match";
import { openTaskCondition } from "../open-task";
import { insertWithinProjectLimit } from "../within-limit";
import { raiseTaskChangeSeq, taskChangeSeq } from "../task-changes";
import { maxTasksPerProject, taskDescriptionExcerptLength } from "@projectflare/core/domain/task-input";
import { systemClock } from "../../clock";
import { taskEventToRow } from "./task-event-mapper";
import { taskFromRow, taskPatchToRow, type TaskRow, taskToRow } from "./task-mapper";
import { taskStatusColumns, taskStatusFromRow, taskStatusPatchToRow, taskStatusToRow } from "./task-status-mapper";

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

export function createD1TaskRepository(env: Env): TaskRepository & BulkTaskRepository {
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
  /** Tasks without their descriptions (null), which are not read at all: the project's list and the lists across projects. */
  const withoutDescriptions = () =>
    joined()
      .select(columnsButDescription)
      .select(sqlQuery<null>`NULL`.as("description"));
  /**
   * Tasks without their descriptions (up to 100,000 characters each): the first `taskDescriptionExcerptLength`
   * characters only, as `description_excerpt` (the search). A task's own read (findById) has the whole.
   */
  const withExcerpts = () =>
    withoutDescriptions().select(
      sqlQuery<string | null>`substr(t.description, 1, ${sqlQuery.lit(taskDescriptionExcerptLength)})`.as(
        "description_excerpt",
      ),
    );
  /** A task's text, in lower case as `containsPattern` compares it (A–Z only, on both databases). */
  const folded = (column: "t.title" | "t.description") =>
    sql().dialect === "postgres"
      ? sqlQuery<string>`lower(COALESCE(${sqlQuery.ref(column)}, '') COLLATE "C")`
      : sqlQuery<string>`lower(COALESCE(${sqlQuery.ref(column)}, ''))`;

  // The list's order, a task without a status place or a due date sorting by core's `taskSortDefaults`: the same
  // values a cursor carries. Inlined as literals, so the ORDER BY and the cursor's comparison read alike. Text by
  // code unit, as `compareTasksInBoardOrder` compares it (codeUnitOrder): no index serves this order either way.
  const statusPositionOrder = sqlQuery`COALESCE(s.position, ${sqlQuery.lit(taskSortDefaults.statusPosition)})`;
  const byCodeUnit = (text: Parameters<typeof codeUnitOrder>[1]) => codeUnitOrder(sql().dialect, text);
  const dueOnOrder = () => byCodeUnit(sqlQuery`COALESCE(t.due_on, ${sqlQuery.lit(taskSortDefaults.dueOn)})`);

  return {
    listByProjectId: async (projectId) => {
      // Sorted here, not by the database: its ORDER BY (on expressions and a joined column, which no index serves)
      // sorts every row with its columns in a temporary B-tree, about a fifth of the query at 10,000 tasks, while
      // sorting the read tasks takes a few milliseconds. Only a project holding more than the limit (from before it,
      // or a restored backup) needs the database's order, to list the first `maxTasksPerProject` of it.
      const listed = () => withoutDescriptions().where("t.project_id", "=", projectId);
      // Tasks are only ever added with the project's next number, so a counter within the limit proves the project
      // holds no more (numberedTaskInsert): then its tasks are read once, as they come, and sorted here. Past it the
      // database sorts, in one read too: the counter, read once for the LIMIT, makes this one read nothing (a
      // condition in WHERE would be checked against every task). That includes a project that has had more tasks
      // than the limit but holds fewer now.
      const read = (await listed()
        .limit(
          sqlQuery<number>`CASE WHEN (SELECT p2.last_task_number FROM projects p2 WHERE p2.id = ${projectId}) <= ${sqlQuery.lit(maxTasksPerProject)} THEN ${sqlQuery.lit(maxTasksPerProject + 1)} ELSE 0 END`,
        )
        .execute()) as TaskRow[];
      // More than the counter allows only when the tasks were written otherwise (a restored backup): sorted below.
      if (read.length <= maxTasksPerProject && (read.length || !(await numberedPastLimit(sql().db, projectId)))) {
        return read.map(taskFromRow).sort(compareTasksInBoardOrder);
      }
      const results = (await listed()
        .orderBy(statusPositionOrder, "asc")
        .orderBy(dueOnOrder(), "asc")
        .orderBy(byCodeUnit("t.created_at"), "asc")
        .orderBy(byCodeUnit("t.id"), "asc")
        .limit(maxTasksPerProject)
        .execute()) as TaskRow[];

      return results.map(taskFromRow);
    },
    taskChangeState: async (projectId) => {
      const row = await sql()
        .db.selectFrom("projects")
        .select(["task_change_seq", "task_reset_seq", "last_task_number"])
        .where("id", "=", projectId)
        .executeTakeFirst();
      return row
        ? {
            changeSeq: Number(row.task_change_seq),
            resetSeq: Number(row.task_reset_seq),
            lastTaskNumber: Number(row.last_task_number),
          }
        : null;
    },
    listChangedSince: async (projectId, cursor, limit) => {
      // From tasks_project_change_seq_idx: only the changed tasks are read, however many the project holds.
      const rows = (await withoutDescriptions()
        .where("t.project_id", "=", projectId)
        .where("t.change_seq", ">", cursor)
        .limit(limit)
        .execute()) as TaskRow[];
      return rows.map(taskFromRow);
    },
    search: async (projectId, search) => {
      // Matched on the whole description, returned without it (as the list): MCP `tasks.get` reads one whole.
      // An assignee's tasks are found from tasks_assignee_idx, not by reading the project's (taskProjectIdUnindexed).
      const project = search.assigneeUserId ? taskProjectIdUnindexed(sql().dialect) : sqlQuery.ref("t.project_id");
      let query = withExcerpts().where(project, "=", projectId);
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
          sqlQuery<boolean>`(${statusPositionOrder}, ${dueOnOrder()}, ${byCodeUnit("t.created_at")}, ${byCodeUnit("t.id")}) > (${statusPosition}, ${dueOn}, ${createdAt}, ${id})`,
        );
      }
      const results = (await query
        .orderBy(statusPositionOrder, "asc")
        .orderBy(dueOnOrder(), "asc")
        .orderBy(byCodeUnit("t.created_at"), "asc")
        .orderBy(byCodeUnit("t.id"), "asc")
        .limit(search.limit)
        .execute()) as TaskRow[];
      return results.map(taskFromRow);
    },
    listByProjectIds: async (projectIds, filter) => {
      if (!projectIds.length) return [];
      let query = withoutDescriptions().where("t.project_id", "in", sqlList(sql().dialect, projectIds));
      if (filter.assigneeUserId) query = query.where("t.assignee_user_id", "=", filter.assigneeUserId);
      // Open as core `isOpenTask` says: a status that is no longer defined counts as open, as on the board.
      if (filter.openOnly) query = query.where(openTaskCondition);
      const results = (await query
        .orderBy(dueOnOrder(), "asc")
        .orderBy(byCodeUnit("t.project_id"), "asc")
        .orderBy(statusPositionOrder, "asc")
        .orderBy(byCodeUnit("t.created_at"), "asc")
        .orderBy(byCodeUnit("t.id"), "asc")
        .limit(filter.limit)
        .execute()) as TaskRow[];
      return results.map(taskFromRow);
    },
    figuresByProject: async (projectIds, today) => {
      if (!projectIds.length) return [];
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
      const row = (await tasks().where("t.id", "=", id).executeTakeFirst()) as TaskRow | undefined;
      return row ? taskFromRow(row) : null;
    },
    findByKey: async (workspaceId, key, number) => {
      const row = (await tasks()
        .where("p.workspace_id", "=", workspaceId)
        .where("p.key", "=", key)
        .where("t.number", "=", number)
        .executeTakeFirst()) as TaskRow | undefined;
      return row ? taskFromRow(row) : null;
    },
    findByKeys: async (workspaceId, keys) => {
      if (!keys.length) return [];
      const { dialect } = sql();
      // One condition per project key, its numbers looked up together through (project_id, number).
      const numbers = new Map<string, number[]>();
      for (const { key, number } of keys) numbers.set(key, [...(numbers.get(key) ?? []), number]);
      const rows = (await withoutDescriptions()
        .where("p.workspace_id", "=", workspaceId)
        .where((eb) =>
          eb.or(
            [...numbers].map(([key, list]) =>
              eb.and([eb("p.key", "=", key), sqlIn(dialect, "t.number", list, "integer")]),
            ),
          ),
        )
        .execute()) as TaskRow[];
      return rows.map(taskFromRow);
    },
    count: async (projectId) => {
      return taskCount(sql().db, projectId);
    },
    create: async (task, events = [], guard = {}) => {
      const { db, batch, dialect } = sql();
      const insert = numberedTaskInsert(db, dialect, taskToRow(task));
      const tree =
        guard.treeVersion === undefined
          ? []
          : [treeGuard(db, dialect, guard.treeVersion).where("id", "=", task.projectId)];
      const run = guard.recurrenceRun ? [recurrenceRunCreated(db, dialect, guard.recurrenceRun, task.id)] : [];
      try {
        // The change, its history and the work that follows it (automations, notifications): all or none.
        await batch([...tree, ...insert, ...insertTaskEvents(db, events), ...insertTaskOutbox(db, events), ...run]);
        return { ok: true };
      } catch (failure) {
        if ((await taskCount(db, task.projectId)) >= maxTasksPerProject) return { ok: false, reason: "limit" };
        if (guard.treeVersion === undefined) throw failure;
        const project = await db
          .selectFrom("projects")
          .select("task_tree_version")
          .where("id", "=", task.projectId)
          .executeTakeFirst();
        if (project && Number(project.task_tree_version) === guard.treeVersion) throw failure;
        return { ok: false, reason: "tree_moved" };
      }
    },
    update: async (id, patch, events, guard) => {
      const { db, batch, dialect } = sql();
      const changed = raiseTaskChangeSeq(db).where(
        "id",
        "=",
        db.selectFrom("tasks").select("project_id").where("id", "=", id),
      );
      const update = versionedUpdate(db, dialect, id, patch, guard.version);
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
        await batch([changed, ...tree, update, ...insertTaskEvents(db, events), ...insertTaskOutbox(db, events)]);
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
    findByIds: async (ids) => {
      if (!ids.length) return [];
      const rows = (await tasks().where("t.id", "in", sqlList(sql().dialect, ids)).execute()) as TaskRow[];
      return rows.map(taskFromRow);
    },
    updateMany: async (writes, guard) => {
      const { db, batch, dialect } = sql();
      const tree =
        guard.treeVersion === undefined
          ? []
          : [treeGuard(db, dialect, guard.treeVersion).where("id", "=", guard.projectId)];
      const updates = writes.map((write) => versionedUpdate(db, dialect, write.id, write.patch, write.version));
      const events = writes.flatMap((write) => write.events);
      try {
        // Every change, its history and its follow-up work: a guard that does not hold rolls back all of them.
        await batch([
          raiseTaskChangeSeq(db).where("id", "=", guard.projectId),
          ...tree,
          ...updates,
          ...sqlRowChunks(events.map(taskEventToRow)).map((rows) => db.insertInto("task_events").values(rows)),
          ...insertTaskOutboxes(
            db,
            writes.map((write) => write.events),
          ),
        ]);
        return true;
      } catch (failure) {
        const [current, project] = await Promise.all([
          db
            .selectFrom("tasks")
            .select(["id", "version"])
            .where(
              "id",
              "in",
              sqlList(
                dialect,
                writes.map((write) => write.id),
              ),
            )
            .execute(),
          db.selectFrom("projects").select("task_tree_version").where("id", "=", guard.projectId).executeTakeFirst(),
        ]);
        const versions = new Map(current.map((row) => [row.id, Number(row.version)]));
        const moved =
          writes.some((write) => versions.get(write.id) !== write.version) ||
          (guard.treeVersion !== undefined && Number(project?.task_tree_version) !== guard.treeVersion);
        if (moved) return false;
        throw failure;
      }
    },
    treeAround: async (projectId, { ancestorsOf, descendantsOf }) => {
      if (!ancestorsOf.length && !descendantsOf.length) return [];
      const { db, dialect } = sql();
      // UNION (not UNION ALL): a row met again is not followed again, so a cycle in the stored tree ends the walk.
      // Each step must look up the rows it follows: up by the primary key, down by tasks_parent_task_id_idx. Given
      // `t.project_id = ?`, SQLite walked an index on project_id alone instead (tasks_project_id_idx), reading every
      // task of the project at each step: there the comparison is kept out of the indexes' reach (unary +). On
      // PostgreSQL the ids are an array, whose length the planner knows (it takes a JSON list for 100 rows and then
      // hashes the whole project's tasks at each step).
      const project = taskProjectIdUnindexed(dialect);
      const ids = (list: string[]) =>
        dialect === "postgres" ? sqlQuery`(SELECT unnest(CAST(${list} AS text[])))` : sqlList(dialect, list);
      const { rows } = await sqlQuery<{ id: string; project_id: string; parent_task_id: string | null }>`
        WITH RECURSIVE
          up (id, project_id, parent_task_id) AS (
            SELECT id, project_id, parent_task_id FROM tasks
            WHERE project_id = ${projectId} AND id IN ${ids(ancestorsOf)}
            UNION
            SELECT t.id, t.project_id, t.parent_task_id FROM tasks t JOIN up ON t.id = up.parent_task_id
            WHERE ${project} = ${projectId}
          ),
          down (id, project_id, parent_task_id) AS (
            SELECT id, project_id, parent_task_id FROM tasks
            WHERE project_id = ${projectId} AND id IN ${ids(descendantsOf)}
            UNION
            SELECT t.id, t.project_id, t.parent_task_id FROM tasks t JOIN down ON t.parent_task_id = down.id
            WHERE ${project} = ${projectId}
          )
        SELECT id, project_id, parent_task_id FROM up
        UNION
        SELECT id, project_id, parent_task_id FROM down
      `.execute(db);
      return rows.map((row) => ({ id: row.id, projectId: row.project_id, parentTaskId: row.parent_task_id }));
    },
    listAround: async (projectId, { ids, childrenOf }) => {
      // Each side from an index: the primary key for the ids, tasks_parent_task_id_idx for the children (the
      // project checked on the rows found, taskProjectIdUnindexed; on PostgreSQL the ids are an array, sqlIn).
      const { dialect } = sql();
      const rows = (await withoutDescriptions()
        .where(taskProjectIdUnindexed(dialect), "=", projectId)
        .where((eb) =>
          ids.length
            ? eb.or([sqlIn(dialect, "t.id", ids), eb("t.parent_task_id", "=", childrenOf)])
            : eb("t.parent_task_id", "=", childrenOf),
        )
        .execute()) as TaskRow[];
      return rows.map(taskFromRow).sort(compareTasksInBoardOrder);
    },
    treeVersion: async (projectId) => {
      const row = await sql()
        .db.selectFrom("projects")
        .select("task_tree_version")
        .where("id", "=", projectId)
        .executeTakeFirst();
      return Number(row?.task_tree_version ?? 0);
    },
    taxonomyBelongsToProject: async (kind, id, projectId) => {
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
      const rows = await sql()
        .db.selectFrom("task_statuses")
        .select(taskStatusColumns)
        .where("project_id", "=", projectId)
        .orderBy("position", "asc")
        .orderBy("created_at", "asc")
        .orderBy("id", "asc")
        .execute();
      return rows.map(taskStatusFromRow);
    },
    createStatus: async (status, maxStatuses) => {
      return insertWithinProjectLimit(sql(), {
        table: "task_statuses",
        row: taskStatusToRow(status),
        projectId: status.projectId,
        max: maxStatuses,
      });
    },
    updateStatus: async (projectId, statusId, patch) => {
      await sql()
        .db.updateTable("task_statuses")
        .set(taskStatusPatchToRow(patch))
        .where("project_id", "=", projectId)
        .where("id", "=", statusId)
        .execute();
    },
  };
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
function numberedTaskInsert(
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
        // The list's changes count the new task (as raiseTaskChangeSeq), in the statement that numbers it.
        task_change_seq: eb("task_change_seq", "+", 1),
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
      change_seq: eb.selectFrom("projects").select("task_change_seq").where("id", "=", values.project_id),
    })),
  ];
}

/** How many tasks the project holds: `maxTasksPerProject` or more is why a new task's batch failed, if it did. */
/** Whether the project's task counter is past `maxTasksPerProject` (it may have held more tasks than that). */
async function numberedPastLimit(db: SqlDatabase["db"], projectId: string) {
  const row = await db.selectFrom("projects").select("last_task_number").where("id", "=", projectId).executeTakeFirst();
  return Number(row?.last_task_number ?? 0) > maxTasksPerProject;
}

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

/** A task's changed fields, written only if it is still at `version` (raised by one); fails its batch otherwise. */
function versionedUpdate(
  db: SqlDatabase["db"],
  dialect: SqlDatabase["dialect"],
  id: string,
  patch: Parameters<typeof taskPatchToRow>[0],
  version: number,
) {
  return db
    .updateTable("tasks")
    .set((eb) => ({
      // Only the fields that change: whatever another write gave the others stays.
      ...taskPatchToRow(patch),
      // Its batch raised the project's counter first (raiseTaskChangeSeq).
      change_seq: taskChangeSeq,
      version: eb
        .case()
        .when("version", "=", version)
        .then(eb("version", "+", 1))
        .else(failingValue(dialect))
        .end(),
    }))
    .where("id", "=", id);
}

/** History rows, written in the same batch (transaction) as the change they describe. */
export function insertTaskEvents(db: SqlDatabase["db"], events: TaskEvent[]) {
  return events.map((event) => db.insertInto("task_events").values(taskEventToRow(event)));
}

/**
 * New tasks, in order, with their history and follow-up work, in one transaction (an import's chunk). Each takes
 * the project's next number, so the numbers follow the order given.
 */
export async function createTasksInOrder(
  env: Env,
  items: { task: Task; events: TaskEvent[] }[],
): Promise<{ ok: true } | { ok: false; reason: "limit" }> {
  if (!items.length) return { ok: true };
  const { db, batch, dialect } = database(env);
  const statements = items.flatMap(({ task, events }) => [
    ...numberedTaskInsert(db, dialect, taskToRow(task)),
    ...insertTaskEvents(db, events),
    ...insertTaskOutbox(db, events),
  ]);
  try {
    await batch(statements);
    return { ok: true };
  } catch (failure) {
    const projectId = items[0]?.task.projectId;
    if (projectId && (await taskCount(db, projectId)) >= maxTasksPerProject) return { ok: false, reason: "limit" };
    throw failure;
  }
}
