import type { AutomationRuleRepository } from "@projectflare/core/ports/automation";
import type { TaskHistoryRepository } from "@projectflare/core/ports/task-history";
import { maxTasksPerProject } from "@projectflare/core/domain/task-input";
import { sql as sqlQuery } from "kysely";
import { codeUnitOrder, database, sqlList } from "../database";
import { reportTaskFromRow, type ReportTaskRow } from "./task-mapper";
import type { Env } from "../../cloudflare/env";
import { createD1AutomationRepository } from "./automation-repository";
import { createD1MemberRepository } from "./member-repository";
import {
  metricsTaskFromRow,
  statusChangeFromRow,
  taskEventColumns,
  taskEventFromRow,
  type TaskEventRow,
} from "./task-event-mapper";
import { metricsStatusFromRow } from "./task-status-mapper";

export function createD1TaskHistoryRepository(env: Env): TaskHistoryRepository {
  const db = () => {
    return database(env).db;
  };
  return {
    async listTaskEvents(taskId, page) {
      let query = db()
        .selectFrom("task_events as e")
        .leftJoin("users as u", "u.id", "e.actor_user_id")
        .select([...taskEventColumns.map((column) => `e.${column}` as const), "u.name as actor_name"])
        .where("e.task_id", "=", taskId);
      if (page.before !== null) query = query.where("e.occurred_at", "<", page.before);
      // Ties by id in code unit order, as core's timeline merges changes with comments (mergeTaskTimeline).
      const results = (await query
        .orderBy("e.occurred_at", "desc")
        .orderBy(codeUnitOrder(database(env).dialect, "e.id"), "desc")
        .limit(page.limit)
        .execute()) as TaskEventRow[];
      return results.map(taskEventFromRow);
    },
    async listStatusChanges(projectId, { since, until }, bound) {
      let query = db()
        .selectFrom("task_events")
        .select(["task_id", "old_value_json", "new_value_json", "occurred_at as at"])
        .where("project_id", "=", projectId)
        .where("field", "=", "status")
        .where("occurred_at", ">=", since);
      if (until) query = query.where("occurred_at", "<", until);
      const direction = bound.keep === "newest" ? "desc" : "asc";
      const read = await query.orderBy("occurred_at", direction).orderBy("id", direction).limit(bound.limit).execute();
      const results = bound.keep === "newest" ? read.reverse() : read;
      return results.map(statusChangeFromRow);
    },
    async listMetricsTasks(projectId, since, until) {
      const results = await db()
        .selectFrom("tasks as t")
        .select(["t.id", "t.status", "t.created_at"])
        .where("t.project_id", "=", projectId)
        .where((eb) =>
          eb.or([
            until
              ? eb.and([eb("t.created_at", ">=", since), eb("t.created_at", "<", until)])
              : eb("t.created_at", ">=", since),
            eb(
              "t.id",
              "in",
              eb
                .selectFrom("task_events")
                .select("task_id")
                .where("project_id", "=", projectId)
                .where("field", "=", "status")
                .where("occurred_at", ">=", since)
                .where("occurred_at", "<", until ?? "9999"),
            ),
          ]),
        )
        .limit(maxTasksPerProject)
        .execute();
      // Rows written by CURRENT_TIMESTAMP have no zone: they are UTC.
      return results.map(metricsTaskFromRow);
    },
    async listReportTasks(projectId, query) {
      const { db: sql, dialect } = database(env);
      // The tasks whose status changed in a range, as listStatusChanges reads the changes.
      const changed = (since: string, until?: string) => {
        let changes = sql
          .selectFrom("task_events")
          .select("task_id")
          .where("project_id", "=", projectId)
          .where("field", "=", "status")
          .where("occurred_at", ">=", since);
        if (until) changes = changes.where("occurred_at", "<", until);
        return changes;
      };
      const { due } = query;
      const rows = (await sql
        .selectFrom("tasks as t")
        .leftJoin("users as u", "u.id", "t.assignee_user_id")
        .leftJoin("projects as p", "p.id", "t.project_id")
        .select([
          "t.id",
          "t.title",
          "t.status",
          "t.due_on",
          "t.created_at",
          "t.number",
          "p.key as project_key",
          "u.name as assignee_name",
        ])
        .where("t.project_id", "=", projectId)
        .where("t.created_at", "<", query.createdBefore)
        .where((eb) =>
          eb.or([
            eb("t.created_at", ">=", query.createdFrom),
            eb("t.id", "in", changed(query.changedFrom, query.changedBefore)),
            eb.and([
              eb("t.due_on", "is not", null),
              ...(due.before ? [eb("t.due_on", "<", due.before)] : []),
              eb.or([
                eb("t.status", "not in", sqlList(dialect, due.closedStatuses)),
                eb("t.id", "in", changed(due.changedSince)),
              ]),
            ]),
          ]),
        )
        .limit(maxTasksPerProject)
        .execute()) as ReportTaskRow[];
      return rows.map(reportTaskFromRow);
    },
    async listStatuses(projectId) {
      const rows = await db()
        .selectFrom("task_statuses")
        .select(["id", "position", "is_done"])
        .where("project_id", "=", projectId)
        .execute();
      return rows.map(metricsStatusFromRow);
    },
  };
}

export function createD1AutomationRuleRepository(env: Env): AutomationRuleRepository {
  const automations = createD1AutomationRepository(env);
  const members = createD1MemberRepository(env);
  return {
    listRules: automations.listRules,
    countRules: automations.countRules,
    snapshotRule: automations.snapshotRule,
    insertRule: automations.insertRule,
    updateRule: automations.updateRule,
    restoreRule: automations.restoreRule,
    deleteRule: automations.deleteRule,
    resetOverdueChecks: automations.resetOverdueChecks,
    findProjectAccess: (projectId, userId) => members.findProjectAccess(projectId, userId),
    async statusExists(projectId, statusId) {
      return Boolean(
        await database(env)
          .db.selectFrom("task_statuses")
          .select(sqlQuery<number>`1`.as("found"))
          .where("project_id", "=", projectId)
          .where("id", "=", statusId)
          .executeTakeFirst(),
      );
    },
  };
}
