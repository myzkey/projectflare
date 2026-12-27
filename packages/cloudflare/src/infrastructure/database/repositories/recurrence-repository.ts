import { checkRecurrenceRule, type Recurrence, type RecurrenceRun } from "@projectflare/core/domain/recurrence";
import type { RecurrenceRepository, RecurrenceUseCasePorts } from "@projectflare/core/ports/recurrences";
import { sql } from "kysely";
import { database, hasDatabase, sqlList } from "../database";
import type { Env } from "../../cloudflare/env";
import { createD1MemberRepository } from "./member-repository";
import { createTaskTemplateRepository } from "./task-template-repository";

export function createRecurrenceUseCasePorts(env: Env): RecurrenceUseCasePorts {
  return {
    recurrences: createRecurrenceRepository(env),
    templates: createTaskTemplateRepository(env),
    members: hasDatabase(env) ? createD1MemberRepository(env) : null,
    ids: { create: () => crypto.randomUUID() },
    clock: { now: () => new Date().toISOString() },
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

type Row = {
  rule_json: string;
  due_offset_days: number | string;
  start_on_occurrence: number | string | boolean;
  skip_if_open: number | string | boolean;
} & Omit<Recurrence, "rule" | "due_offset_days" | "start_on_occurrence" | "skip_if_open" | "last_run">;

const flag = (value: number | string | boolean) => value === true || Number(value) === 1;

function recurrenceFromRow({ rule_json, ...row }: Row): Recurrence {
  return {
    ...row,
    rule: checkRecurrenceRule(rule_json),
    due_offset_days: Number(row.due_offset_days),
    start_on_occurrence: flag(row.start_on_occurrence),
    skip_if_open: flag(row.skip_if_open),
  };
}

function runFromRow(row: Record<string, unknown>): RecurrenceRun {
  return { ...(row as RecurrenceRun), attempts: Number(row.attempts) };
}

export function createRecurrenceRepository(env: Env): RecurrenceRepository {
  const sqlDb = () => database(env);
  const select = () =>
    sqlDb()
      .db.selectFrom("task_recurrences as r")
      .leftJoin("task_templates as t", "t.id", "r.template_id")
      .select(columns);

  return {
    async list(projectId) {
      if (!hasDatabase(env)) return [];
      const { db, dialect } = sqlDb();
      const rows = (await select()
        .where("r.project_id", "=", projectId)
        .orderBy("r.created_at")
        .orderBy("r.id")
        .execute()) as Row[];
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
      const latest = new Map(runs.map((run) => [run.recurrence_id, runFromRow(run)]));
      return rows.map((row) => ({ ...recurrenceFromRow(row), last_run: latest.get(row.id) ?? null }));
    },
    async findById(id) {
      if (!hasDatabase(env)) return null;
      const row = (await select().where("r.id", "=", id).executeTakeFirst()) as Row | undefined;
      return row ? recurrenceFromRow(row) : null;
    },
    async create(recurrence) {
      if (!hasDatabase(env)) return;
      await sqlDb()
        .db.insertInto("task_recurrences")
        .values({
          id: recurrence.id,
          project_id: recurrence.project_id,
          template_id: recurrence.template_id,
          assignee_user_id: recurrence.assignee_user_id,
          milestone_id: recurrence.milestone_id,
          rule_json: JSON.stringify(recurrence.rule),
          timezone: recurrence.timezone,
          starts_on: recurrence.starts_on,
          ends_on: recurrence.ends_on,
          due_offset_days: recurrence.due_offset_days,
          start_on_occurrence: recurrence.start_on_occurrence ? 1 : 0,
          skip_if_open: recurrence.skip_if_open ? 1 : 0,
          next_run_at: recurrence.next_run_at,
          paused_at: recurrence.paused_at,
          paused_reason: recurrence.paused_reason,
          created_by_user_id: recurrence.created_by_user_id,
          created_at: recurrence.created_at,
          updated_at: recurrence.updated_at,
        })
        .execute();
    },
    async update(id, fields, now) {
      if (!hasDatabase(env)) return;
      const { rule, start_on_occurrence, skip_if_open, ...rest } = fields;
      await sqlDb()
        .db.updateTable("task_recurrences")
        .set({
          ...rest,
          ...(rule ? { rule_json: JSON.stringify(rule) } : {}),
          ...(start_on_occurrence === undefined ? {} : { start_on_occurrence: start_on_occurrence ? 1 : 0 }),
          ...(skip_if_open === undefined ? {} : { skip_if_open: skip_if_open ? 1 : 0 }),
          updated_at: now,
        })
        .where("id", "=", id)
        .execute();
    },
    async delete(id) {
      if (!hasDatabase(env)) return;
      const { db, batch } = sqlDb();
      // Runs go with it (the foreign key cascades on PostgreSQL; D1 is told too).
      await batch([
        db.deleteFrom("task_recurrence_runs").where("recurrence_id", "=", id),
        db.deleteFrom("task_recurrences").where("id", "=", id),
      ]);
    },
    async pause(id, reason, now) {
      if (!hasDatabase(env)) return;
      await sqlDb()
        .db.updateTable("task_recurrences")
        .set({ paused_at: now, paused_reason: reason, updated_at: now })
        .where("id", "=", id)
        .execute();
    },
    async resume(id, nextRunAt, now) {
      if (!hasDatabase(env)) return;
      await sqlDb()
        .db.updateTable("task_recurrences")
        .set({ paused_at: null, paused_reason: null, next_run_at: nextRunAt, updated_at: now })
        .where("id", "=", id)
        .execute();
    },
    async pauseWithoutTemplate(projectId, now) {
      if (!hasDatabase(env)) return;
      await sqlDb()
        .db.updateTable("task_recurrences")
        .set({ paused_at: now, paused_reason: "template_deleted", updated_at: now })
        .where("project_id", "=", projectId)
        .where("paused_at", "is", null)
        // Cleared by the foreign key, or left pointing at nothing where foreign keys are not enforced.
        .where(({ eb, not, exists, selectFrom }) =>
          eb.or([
            eb("template_id", "is", null),
            not(
              exists(
                selectFrom("task_templates as t").select("t.id").whereRef("t.id", "=", "task_recurrences.template_id"),
              ),
            ),
          ]),
        )
        .execute();
    },
    async listRuns(recurrenceId, limit) {
      if (!hasDatabase(env)) return [];
      const rows = await sqlDb()
        .db.selectFrom("task_recurrence_runs")
        .selectAll()
        .where("recurrence_id", "=", recurrenceId)
        .orderBy("occurrence_date", "desc")
        .limit(limit)
        .execute();
      return rows.map(runFromRow);
    },
    async count(projectId) {
      if (!hasDatabase(env)) return 0;
      const row = await sqlDb()
        .db.selectFrom("task_recurrences")
        .select((eb) => eb.fn.countAll<number | string>().as("n"))
        .where("project_id", "=", projectId)
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },
    async listDue(now, limit, perProject) {
      if (!hasDatabase(env)) return [];
      const { db } = sqlDb();
      const due = db
        .selectFrom("task_recurrences")
        .select([
          "id",
          "next_run_at",
          sql<number>`row_number() over (partition by project_id order by next_run_at, id)`.as("turn"),
        ])
        .where("paused_at", "is", null)
        .where("next_run_at", "is not", null)
        .where("next_run_at", "<=", now);
      const rows = (await select()
        .innerJoin(due.as("d"), "d.id", "r.id")
        .where("d.turn", "<=", perProject)
        .orderBy("d.turn")
        .orderBy("r.next_run_at")
        .orderBy("r.id")
        .limit(limit)
        .execute()) as Row[];
      return rows.map(recurrenceFromRow);
    },
    async milestoneExists(projectId, milestoneId) {
      if (!hasDatabase(env)) return false;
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
      return { started: Boolean(inserted), run: runFromRow(row) };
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
  };
}

/** The recurrence a task was made by, for its details ("From recurrence: <template>"). */
export async function recurrenceOfTask(env: Env, taskId: string) {
  if (!hasDatabase(env)) return null;
  const row = await database(env)
    .db.selectFrom("task_recurrence_runs as run")
    .innerJoin("task_recurrences as r", "r.id", "run.recurrence_id")
    .leftJoin("task_templates as t", "t.id", "r.template_id")
    .select(["r.id", "t.name as template_name", "run.occurrence_date"])
    .where("run.task_id", "=", taskId)
    .executeTakeFirst();
  return row ?? null;
}
