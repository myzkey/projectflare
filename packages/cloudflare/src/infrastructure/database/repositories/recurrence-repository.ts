import type { RecurrenceRepository, RecurrenceUseCasePorts } from "@projectflare/core/ports/recurrences";
import { sql } from "kysely";
import { codeUnitOrder, database, sqlList } from "../database";
import type { Env } from "../../cloudflare/env";
import { createD1MemberRepository } from "./member-repository";
import { createTaskTemplateRepository } from "./task-template-repository";
import { systemClock } from "../../clock";
import {
  recurrenceFromRow,
  recurrencePatchToRow,
  type RecurrenceRow,
  recurrenceRunFromRow,
  recurrenceToRow,
  taskRecurrenceOriginFromRow,
} from "./recurrence-mapper";

export function createRecurrenceUseCasePorts(env: Env): RecurrenceUseCasePorts {
  return {
    recurrences: createRecurrenceRepository(env),
    templates: createTaskTemplateRepository(env),
    members: createD1MemberRepository(env),
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
  };
}

const columns = [
  "r.id",
  "r.project_id",
  "r.template_id",
  "t.name as template_name",
  "r.assignee_user_id",
  "r.milestone_id",
  "r.rule_json",
  "r.timezone",
  "r.starts_on",
  "r.ends_on",
  "r.due_offset_days",
  "r.start_on_occurrence",
  "r.skip_if_open",
  "r.next_run_at",
  "r.paused_at",
  "r.paused_reason",
  "r.created_by_user_id",
  "r.created_at",
  "r.updated_at",
] as const;

export function createRecurrenceRepository(env: Env): RecurrenceRepository {
  const sqlDb = () => database(env);
  const select = () =>
    sqlDb()
      .db.selectFrom("task_recurrences as r")
      .leftJoin("task_templates as t", "t.id", "r.template_id")
      .select(columns);

  return {
    async list(projectId) {
      const { db, dialect } = sqlDb();
      const rows = (await select()
        .where("r.project_id", "=", projectId)
        .orderBy("r.created_at")
        .orderBy("r.id")
        .execute()) as RecurrenceRow[];
      if (!rows.length) return [];
      // The latest run of each, in one query.
      const runs = await db
        .selectFrom("task_recurrence_runs as run")
        .selectAll()
        .where(
          "run.recurrence_id",
          "in",
          sqlList(
            dialect,
            rows.map((row) => row.id),
          ),
        )
        .where(({ eb, selectFrom }) =>
          eb(
            "run.occurrence_date",
            "=",
            selectFrom("task_recurrence_runs as latest")
              .select((inner) => inner.fn.max("latest.occurrence_date").as("date"))
              .whereRef("latest.recurrence_id", "=", "run.recurrence_id"),
          ),
        )
        .execute();
      const latest = new Map(runs.map((run) => [run.recurrence_id, recurrenceRunFromRow(run)]));
      return rows.map((row) => ({ ...recurrenceFromRow(row), lastRun: latest.get(row.id) ?? null }));
    },
    async findById(id) {
      const row = (await select().where("r.id", "=", id).executeTakeFirst()) as RecurrenceRow | undefined;
      return row ? recurrenceFromRow(row) : null;
    },
    async create(recurrence) {
      await sqlDb().db.insertInto("task_recurrences").values(recurrenceToRow(recurrence)).execute();
    },
    async update(id, fields, now) {
      await sqlDb()
        .db.updateTable("task_recurrences")
        .set(recurrencePatchToRow(fields, now))
        .where("id", "=", id)
        .execute();
    },
    async delete(id) {
      const { db, batch } = sqlDb();
      // Runs go with it (the foreign key cascades on PostgreSQL; D1 is told too).
      await batch([
        db.deleteFrom("task_recurrence_runs").where("recurrence_id", "=", id),
        db.deleteFrom("task_recurrences").where("id", "=", id),
      ]);
    },
    async pause(id, reason, now) {
      await sqlDb()
        .db.updateTable("task_recurrences")
        .set({ paused_at: now, paused_reason: reason, updated_at: now })
        .where("id", "=", id)
        .execute();
    },
    async resume(id, nextRunAt, now) {
      await sqlDb()
        .db.updateTable("task_recurrences")
        .set({ paused_at: null, paused_reason: null, next_run_at: nextRunAt, updated_at: now })
        .where("id", "=", id)
        .execute();
    },
    async pauseForTemplate(templateId, reason, now) {
      await sqlDb()
        .db.updateTable("task_recurrences")
        .set({ paused_at: now, paused_reason: reason, updated_at: now })
        .where("template_id", "=", templateId)
        .where("paused_at", "is", null)
        .execute();
    },
    async listRuns(recurrenceId, limit) {
      const rows = await sqlDb()
        .db.selectFrom("task_recurrence_runs")
        .selectAll()
        .where("recurrence_id", "=", recurrenceId)
        .orderBy("occurrence_date", "desc")
        .limit(limit)
        .execute();
      return rows.map(recurrenceRunFromRow);
    },
    async count(projectId) {
      const row = await sqlDb()
        .db.selectFrom("task_recurrences")
        .select((eb) => eb.fn.countAll<number | string>().as("n"))
        .where("project_id", "=", projectId)
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },
    async listDue(now, limit, perProject) {
      const { db, dialect } = sqlDb();
      // Each project's turn by next run, then id, by code unit as on D1.
      const byCodeUnit = (text: string) => codeUnitOrder(dialect, text);
      const due = db
        .selectFrom("task_recurrences")
        .select([
          "id",
          "next_run_at",
          sql<number>`row_number() over (partition by project_id order by ${byCodeUnit("next_run_at")}, ${byCodeUnit("id")})`.as(
            "turn",
          ),
        ])
        .where("paused_at", "is", null)
        .where("next_run_at", "is not", null)
        .where("next_run_at", "<=", now);
      const rows = (await select()
        .innerJoin(due.as("d"), "d.id", "r.id")
        .where("d.turn", "<=", perProject)
        .orderBy("d.turn")
        .orderBy(byCodeUnit("r.next_run_at"))
        .orderBy(byCodeUnit("r.id"))
        .limit(limit)
        .execute()) as RecurrenceRow[];
      return rows.map(recurrenceFromRow);
    },
    async milestoneExists(projectId, milestoneId) {
      const row = await sqlDb()
        .db.selectFrom("task_milestones")
        .select("id")
        .where("id", "=", milestoneId)
        .where("project_id", "=", projectId)
        .executeTakeFirst();
      return Boolean(row);
    },
    async startRun(input) {
      const { db } = sqlDb();
      const inserted = await db
        .insertInto("task_recurrence_runs")
        .values({
          id: input.id,
          recurrence_id: input.recurrenceId,
          occurrence_date: input.occurrenceDate,
          status: "running",
          task_id: null,
          attempts: 1,
          error: null,
          created_at: input.now,
          updated_at: input.now,
        })
        .onConflict((oc) => oc.columns(["recurrence_id", "occurrence_date"]).doNothing())
        .returning("id")
        .executeTakeFirst();
      const row = await db
        .selectFrom("task_recurrence_runs")
        .selectAll()
        .where("recurrence_id", "=", input.recurrenceId)
        .where("occurrence_date", "=", input.occurrenceDate)
        .executeTakeFirstOrThrow();
      return { started: Boolean(inserted), run: recurrenceRunFromRow(row) };
    },
    async retakeRun(runId, now, staleBefore) {
      const row = await sqlDb()
        .db.updateTable("task_recurrence_runs")
        .set((eb) => ({ attempts: eb("attempts", "+", 1), error: null, updated_at: now }))
        .where("id", "=", runId)
        .where("status", "=", "running")
        .where((eb) => eb.or([eb("error", "is not", null), eb("updated_at", "<", staleBefore)]))
        .returning("attempts")
        .executeTakeFirst();
      return row ? Number(row.attempts) : null;
    },
    async finishRun(runId, status, result, now) {
      await sqlDb()
        .db.updateTable("task_recurrence_runs")
        .set({ status, task_id: result.taskId ?? null, error: result.error ?? null, updated_at: now })
        .where("id", "=", runId)
        .execute();
    },
    async releaseRun(runId, error, now) {
      await sqlDb()
        .db.updateTable("task_recurrence_runs")
        .set({ error, updated_at: now })
        .where("id", "=", runId)
        .where("status", "=", "running")
        .execute();
    },
    async recordMissed(recurrenceId, dates, ids, now) {
      if (!dates.length) return;
      const { db, batch } = sqlDb();
      await batch(
        dates.map((date) =>
          db
            .insertInto("task_recurrence_runs")
            .values({
              id: ids(),
              recurrence_id: recurrenceId,
              occurrence_date: date,
              status: "missed",
              task_id: null,
              attempts: 0,
              error: null,
              created_at: now,
              updated_at: now,
            })
            .onConflict((oc) => oc.columns(["recurrence_id", "occurrence_date"]).doNothing()),
        ),
      );
    },
    async advance(id, expected, nextRunAt, now) {
      await sqlDb()
        .db.updateTable("task_recurrences")
        .set({ next_run_at: nextRunAt, updated_at: now })
        .where("id", "=", id)
        .where((eb) => (expected === null ? eb("next_run_at", "is", null) : eb("next_run_at", "=", expected)))
        .execute();
    },
    async lastCreatedTaskId(recurrenceId) {
      const row = await sqlDb()
        .db.selectFrom("task_recurrence_runs")
        .select("task_id")
        .where("recurrence_id", "=", recurrenceId)
        .where("status", "=", "created")
        .where("task_id", "is not", null)
        .orderBy("occurrence_date", "desc")
        .limit(1)
        .executeTakeFirst();
      return row?.task_id ?? null;
    },
    async findByTask(taskId) {
      const row = await sqlDb()
        .db.selectFrom("task_recurrence_runs as run")
        .innerJoin("task_recurrences as r", "r.id", "run.recurrence_id")
        .leftJoin("task_templates as t", "t.id", "r.template_id")
        .select(["r.id", "t.name as template_name", "run.occurrence_date"])
        .where("run.task_id", "=", taskId)
        .executeTakeFirst();
      return row ? taskRecurrenceOriginFromRow(row) : null;
    },
  };
}
