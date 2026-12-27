import {
  type AutomationAction,
  type AutomationRule,
  automationRuleLimitError,
  type CountedRule,
} from "@projectflare/core/domain/automation";
import type { AutomationQueueMessage } from "@projectflare/core/ports/queue";
import { sql as sqlQuery } from "kysely";
import { database, hasDatabase, sqlList, sqlRowChunks, sqlTimestamp } from "../database";
import type { Env } from "../../cloudflare/env";

type RuleRow = {
  id: string;
  project_id: string;
  name: string;
  enabled: number;
  trigger_json: string;
  conditions_json: string;
  actions_json: string;
  cascades: number;
};

function ruleFromRow(row: RuleRow): AutomationRule | null {
  try {
    return {
      id: row.id,
      project_id: row.project_id,
      name: row.name,
      enabled: Boolean(row.enabled),
      trigger: JSON.parse(row.trigger_json),
      conditions: JSON.parse(row.conditions_json),
      actions: JSON.parse(row.actions_json),
      cascade: Boolean(row.cascades),
    };
  } catch {
    // A rule that cannot be read never runs.
    return null;
  }
}

export function createD1AutomationRepository(env: Env) {
  const db = () => {
    if (!hasDatabase(env)) throw new Error("database_required");
    return database(env).db;
  };
  const ruleColumns = [
    "id",
    "project_id",
    "name",
    "enabled",
    "trigger_json",
    "conditions_json",
    "actions_json",
    "cascades",
  ] as const;
  /** Writes the rule (no limits): false when the rule to edit is not in the project. */
  async function writeRule(rule: AutomationRule, userId: string | null, isNew: boolean, now: string) {
    const values = {
      name: rule.name,
      enabled: rule.enabled ? 1 : 0,
      trigger_json: JSON.stringify(rule.trigger),
      conditions_json: JSON.stringify(rule.conditions),
      actions_json: JSON.stringify(rule.actions),
      cascades: rule.cascade ? 1 : 0,
    };
    if (isNew) {
      await db()
        .insertInto("automation_rules")
        .values({
          ...values,
          id: rule.id,
          project_id: rule.project_id,
          created_by_user_id: userId,
          created_at: sqlTimestamp(now),
          updated_at: sqlTimestamp(now),
        })
        .execute();
      return true;
    }
    const result = await db()
      .updateTable("automation_rules")
      .set({ ...values, updated_at: sqlTimestamp(now) })
      .where("id", "=", rule.id)
      .where("project_id", "=", rule.project_id)
      .executeTakeFirst();
    return Number(result.numUpdatedRows) === 1;
  }
  return {
    async hasEnabledRules(projectId: string) {
      if (!hasDatabase(env)) return false;
      return Boolean(
        await db()
          .selectFrom("automation_rules")
          .select(sqlQuery<number>`1`.as("found"))
          .where("project_id", "=", projectId)
          .where("enabled", "=", 1)
          .limit(1)
          .executeTakeFirst(),
      );
    },
    async listRules(projectId: string, onlyEnabled = false) {
      let query = db().selectFrom("automation_rules").select(ruleColumns).where("project_id", "=", projectId);
      if (onlyEnabled) query = query.where("enabled", "=", 1);
      const results: RuleRow[] = await query.orderBy("created_at").orderBy("id").execute();
      return results.map(ruleFromRow).filter((rule): rule is AutomationRule => rule !== null);
    },
    /**
     * Saves a rule within the project's limits (`automationRuleLimits`, docs/limits.md): every way a rule is saved
     * comes here. Checked before the write, and counted again after it: if concurrent saves passed together, this
     * one is undone and refused (at worst both are).
     */
    async saveRule(rule: AutomationRule, userId: string | null, isNew: boolean, now: string) {
      const counted = async (): Promise<CountedRule[]> =>
        (
          await db()
            .selectFrom("automation_rules")
            .select(["id", "enabled", "cascades"])
            .where("project_id", "=", rule.project_id)
            .execute()
        ).map((row) => ({ id: row.id, enabled: Boolean(row.enabled), cascade: Boolean(row.cascades) }));
      const before = await counted();
      const refused = automationRuleLimitError(rule, before);
      if (refused) throw refused;
      const previous = isNew
        ? undefined
        : await db()
            .selectFrom("automation_rules")
            .select(["name", "enabled", "trigger_json", "conditions_json", "actions_json", "cascades", "updated_at"])
            .where("id", "=", rule.id)
            .where("project_id", "=", rule.project_id)
            .executeTakeFirst();
      if (!isNew && !previous) return false;
      const saved = await writeRule(rule, userId, isNew, now);
      if (!saved) return false;
      // The rule as it was before this save: only concurrent saves are counted against it now.
      const was = before.find((other) => other.id === rule.id);
      const after = (await counted()).filter((other) => other.id !== rule.id);
      const raced = automationRuleLimitError(rule, was ? [...after, was] : after);
      if (raced) {
        if (isNew) await db().deleteFrom("automation_rules").where("id", "=", rule.id).execute();
        else if (previous) {
          await db().updateTable("automation_rules").set(previous).where("id", "=", rule.id).execute();
        }
        throw raced;
      }
      // An overdue rule saved on (new, turned on, or changed): the project's overdue tasks are checked again.
      if (rule.enabled && rule.trigger.type === "task.overdue") {
        await db()
          .deleteFrom("automation_overdue_checks")
          .where("task_id", "in", (eb) => eb.selectFrom("tasks").select("id").where("project_id", "=", rule.project_id))
          .execute();
      }
      return true;
    },
    async deleteRule(projectId: string, ruleId: string) {
      const result = await db()
        .deleteFrom("automation_rules")
        .where("id", "=", ruleId)
        .where("project_id", "=", projectId)
        .executeTakeFirst();
      return Number(result.numDeletedRows) === 1;
    },
    /**
     * Takes up the run for (rule, trigger) again: a failed one (a retry), or a running one whose lease ran out
     * (its worker stopped). Null when there is none to take: never run, finished, or running under a lease.
     * The caller goes on from the actions stored with the run, and with the attempt number it returns.
     */
    async resumeRun(input: { ruleId: string; triggerKey: string; now: string; leaseExpiresAt: string }) {
      const row = await db()
        .updateTable("automation_runs")
        .set((eb) => ({
          status: "running",
          attempts: eb("attempts", "+", 1),
          error: null,
          started_at: input.now,
          finished_at: null,
          lease_expires_at: input.leaseExpiresAt,
        }))
        .where("rule_id", "=", input.ruleId)
        .where("trigger_key", "=", input.triggerKey)
        .where((eb) =>
          eb.or([
            eb("status", "=", "failed"),
            // A run from before leases has none: it stopped long ago.
            eb.and([
              eb("status", "=", "running"),
              eb.or([eb("lease_expires_at", "is", null), eb("lease_expires_at", "<", input.now)]),
            ]),
          ]),
        )
        .returning(["id", "attempts", "actions_json"])
        .executeTakeFirst();
      if (!row) return null;
      return { id: row.id, attempts: Number(row.attempts), actions: parseActions(row.actions_json) };
    },
    /**
     * Starts the run for (rule, trigger), with the actions to run and the message to send again if it stalls.
     * Null when the pair already has a run: a redelivered message or a second cron pass does nothing.
     */
    async claimRun(input: {
      ruleId: string;
      projectId: string;
      taskId: string;
      triggerKey: string;
      now: string;
      leaseExpiresAt: string;
      actions: AutomationAction[];
      message: AutomationQueueMessage;
    }) {
      const id = crypto.randomUUID();
      const row = await db()
        .insertInto("automation_runs")
        .values({
          id,
          rule_id: input.ruleId,
          project_id: input.projectId,
          task_id: input.taskId,
          trigger_key: input.triggerKey,
          status: "running",
          started_at: input.now,
          lease_expires_at: input.leaseExpiresAt,
          actions_json: JSON.stringify(input.actions),
          message_json: JSON.stringify(input.message),
        })
        .onConflict((oc) => oc.columns(["rule_id", "trigger_key"]).doNothing())
        .returning("id")
        .executeTakeFirst();
      return row ? { id: row.id, attempts: 1, actions: input.actions } : null;
    },
    /** Indexes of the run's actions that finished: a retry skips them. */
    async finishedActions(runId: string) {
      const rows = await db()
        .selectFrom("automation_action_runs")
        .select("action_index")
        .where("run_id", "=", runId)
        .execute();
      return new Set(rows.map((row) => Number(row.action_index)));
    },
    async finishAction(runId: string, actionIndex: number, now: string) {
      await db()
        .insertInto("automation_action_runs")
        .values({ run_id: runId, action_index: actionIndex, finished_at: now })
        .onConflict((oc) => oc.columns(["run_id", "action_index"]).doNothing())
        .execute();
    },
    /**
     * Ends the attempt. Only the attempt that holds the run writes: one that was taken over after its lease ran
     * out does not overwrite the newer attempt's result.
     */
    async finishRun(
      runId: string,
      attempt: number,
      status: "succeeded" | "failed" | "skipped",
      error: string | null,
      now: string,
    ) {
      await db()
        .updateTable("automation_runs")
        .set({ status, error, finished_at: now, lease_expires_at: null })
        .where("id", "=", runId)
        .where("attempts", "=", attempt)
        .where("status", "=", "running")
        .execute();
    },
    async budgetSpent(keys: string[]) {
      if (!keys.length) return false;
      return Boolean(
        await db()
          .selectFrom("automation_budgets")
          .select("budget_key")
          .where("budget_key", "in", sqlList(database(env).dialect, keys))
          .where("stopped_at", "is not", null)
          .limit(1)
          .executeTakeFirst(),
      );
    },
    /**
     * Each budget's count goes up only while it stays within its max (one statement, so concurrent runs cannot both
     * pass it). A budget it does not fit in is marked used up, and what the budgets before it took is given back.
     */
    async reserveBudget(input: {
      projectId: string;
      budgets: { key: string; max: number }[];
      amount: number;
      now: string;
    }) {
      const { projectId, budgets, amount, now } = input;
      for (const [index, budget] of budgets.entries()) {
        await db()
          .insertInto("automation_budgets")
          .values({ budget_key: budget.key, project_id: projectId, used: 0, created_at: now })
          .onConflict((oc) => oc.column("budget_key").doNothing())
          .execute();
        const row = await db()
          .updateTable("automation_budgets")
          .set((eb) => ({ used: eb("used", "+", amount) }))
          .where("budget_key", "=", budget.key)
          .where("stopped_at", "is", null)
          .where((eb) => eb(eb("used", "+", amount), "<=", budget.max))
          .returning("used")
          .executeTakeFirst();
        if (row) continue;
        for (const taken of budgets.slice(0, index)) {
          await db()
            .updateTable("automation_budgets")
            .set((eb) => ({ used: eb("used", "-", amount) }))
            .where("budget_key", "=", taken.key)
            .execute();
        }
        await db()
          .updateTable("automation_budgets")
          .set({ stopped_at: now })
          .where("budget_key", "=", budget.key)
          .where("stopped_at", "is", null)
          .execute();
        return { key: budget.key, max: budget.max };
      }
      return null;
    },
    /** Budgets are only needed while a chain runs: the cron deletes those older than this. */
    async deleteBudgetsBefore(before: Date) {
      if (!hasDatabase(env)) return;
      await db().deleteFrom("automation_budgets").where("created_at", "<", before.toISOString()).execute();
    },
    /**
     * Ends the stalled runs (running, lease run out) that can never go on, so they do not hold up the others: those
     * of rules turned off, those that stalled `maxAttempts` times, and those without a message that can be read.
     */
    async finishDeadStalledRuns(now: string, maxAttempts: number) {
      const stalled = () =>
        db()
          .updateTable("automation_runs")
          .set({ finished_at: now, lease_expires_at: null })
          .where("status", "=", "running")
          .where((eb) => eb.or([eb("lease_expires_at", "is", null), eb("lease_expires_at", "<", now)]));
      await stalled()
        .set({ status: "skipped", error: "automation_rule_disabled: the rule was turned off before the run finished" })
        .where("rule_id", "in", (eb) => eb.selectFrom("automation_rules").select("id").where("enabled", "=", 0))
        .execute();
      await stalled()
        .set({
          status: "failed",
          error: `automation_run_stalled: its worker stopped ${maxAttempts} times; retry it from Recent runs`,
        })
        .where("attempts", ">=", maxAttempts)
        .execute();
      // Unreadable messages (none are written so, but one must not block the rest forever).
      const rows = await db()
        .selectFrom("automation_runs")
        .select(["id", "message_json"])
        .where("status", "=", "running")
        .where((eb) => eb.or([eb("lease_expires_at", "is", null), eb("lease_expires_at", "<", now)]))
        .where("message_json", "is not", null)
        .execute();
      const unreadable = rows.filter((row) => parseMessage(row.message_json) === null).map((row) => row.id);
      if (unreadable.length) {
        await stalled()
          .set({ status: "failed", error: "automation_run_unreadable: its saved message cannot be read" })
          .where("id", "in", sqlList(database(env).dialect, unreadable))
          .execute();
      }
    },
    /**
     * Ends a stalled run (running, lease run out) for (rule, trigger) that cannot go on: its rule was turned off or
     * deleted, or its task is gone or moved. A run under a lease is left to its worker.
     */
    async finishStalledRun(input: {
      ruleId: string;
      triggerKey: string;
      status: "failed" | "skipped";
      error: string;
      now: string;
    }) {
      await db()
        .updateTable("automation_runs")
        .set({ status: input.status, error: input.error, finished_at: input.now, lease_expires_at: null })
        .where("rule_id", "=", input.ruleId)
        .where("trigger_key", "=", input.triggerKey)
        .where("status", "=", "running")
        .where((eb) => eb.or([eb("lease_expires_at", "is", null), eb("lease_expires_at", "<", input.now)]))
        .execute();
    },
    /**
     * Messages of runs that stalled (running, lease run out) whose rule is on, oldest first: the cron sends them
     * again. Runs that can never go on are ended first (`finishDeadStalledRuns`), so they do not fill the page.
     */
    async listStalledRuns(now: string, limit: number) {
      const rows = await db()
        .selectFrom("automation_runs as r")
        .innerJoin("automation_rules as a", "a.id", "r.rule_id")
        .select(["r.rule_id", "r.message_json"])
        .where("a.enabled", "=", 1)
        .where("r.status", "=", "running")
        .where((eb) => eb.or([eb("r.lease_expires_at", "is", null), eb("r.lease_expires_at", "<", now)]))
        .where("r.message_json", "is not", null)
        .orderBy("r.started_at")
        .orderBy("r.id")
        .limit(limit)
        .execute();
      return rows.flatMap((row) => {
        const message = parseMessage(row.message_json);
        return message ? [{ ...message, ruleId: row.rule_id }] : [];
      });
    },
    /** One run of the project's rules, with what a retry needs. */
    async findRun(projectId: string, runId: string) {
      const row = await db()
        .selectFrom("automation_runs")
        .select(["id", "rule_id", "status", "message_json"])
        .where("id", "=", runId)
        .where("project_id", "=", projectId)
        .executeTakeFirst();
      if (!row) return null;
      let message: AutomationQueueMessage | null = null;
      try {
        message = row.message_json ? (JSON.parse(row.message_json) as AutomationQueueMessage) : null;
      } catch {
        message = null;
      }
      return { id: row.id, ruleId: row.rule_id, status: row.status, message };
    },
    async listRuns(projectId: string, limit: number) {
      return db()
        .selectFrom("automation_runs as r")
        .innerJoin("automation_rules as a", "a.id", "r.rule_id")
        .select([
          "r.id",
          "r.rule_id",
          "a.name as rule_name",
          "r.task_id",
          "r.trigger_key",
          "r.status",
          "r.attempts",
          "r.error",
          "r.started_at",
          "r.finished_at",
        ])
        .where("r.project_id", "=", projectId)
        .orderBy("r.started_at", "desc")
        .orderBy("r.id", "desc")
        .limit(limit)
        .execute();
    },
    /**
     * Open tasks past their due date, in projects that have an overdue rule, that were not sent yet for their due
     * date as they are now (`automation_overdue_checks`). At most `perProject` of each project and `perPass` in
     * all, taken in turn: every project's first (by due date, then id), then every project's second, and so on, so
     * a project with many cannot hold up the others.
     */
    async listOverdueTasks(today: string, limits: { perPass: number; perProject: number }) {
      // The trigger type lives in JSON: read it here rather than with a dialect-specific JSON function.
      const rules = await db()
        .selectFrom("automation_rules")
        .select(["project_id", "trigger_json"])
        .where("enabled", "=", 1)
        .execute();
      const projectIds = [
        ...new Set(
          rules.filter((rule) => triggerType(rule.trigger_json) === "task.overdue").map((rule) => rule.project_id),
        ),
      ];
      if (!projectIds.length) return [];
      const ranked = db()
        .selectFrom("tasks as t")
        .innerJoin("task_statuses as s", (join) =>
          join.onRef("s.project_id", "=", "t.project_id").onRef("s.id", "=", "t.status"),
        )
        .select([
          "t.id",
          "t.project_id",
          "t.due_on",
          "t.updated_at",
          sqlQuery<number>`row_number() over (partition by t.project_id order by t.due_on, t.id)`.as("turn"),
        ])
        .where("t.due_on", "is not", null)
        .where("t.due_on", "<", today)
        .where("s.is_done", "=", 0)
        .where("s.is_archived", "=", 0)
        .where("t.project_id", "in", sqlList(database(env).dialect, projectIds))
        .where(({ not, exists, selectFrom }) =>
          not(
            exists(
              selectFrom("automation_overdue_checks as c")
                .select("c.task_id")
                .whereRef("c.task_id", "=", "t.id")
                .whereRef("c.due_on", "=", "t.due_on")
                .whereRef("c.task_updated_at", "=", "t.updated_at"),
            ),
          ),
        );
      const rows = await db()
        .selectFrom(ranked.as("o"))
        .select(["o.id", "o.project_id", "o.due_on", "o.updated_at"])
        .where("o.turn", "<=", limits.perProject)
        .orderBy("o.turn")
        .orderBy("o.due_on")
        .orderBy("o.id")
        .limit(limits.perPass)
        .execute();
      return rows as { id: string; project_id: string; due_on: string; updated_at: string }[];
    },
    /** Records overdue tasks as sent for their due date as they are now: the scan leaves them out after. */
    async markOverdueChecked(tasks: { id: string; due_on: string; updated_at: string }[], now: string) {
      const values = tasks.map((task) => ({
        task_id: task.id,
        due_on: task.due_on,
        task_updated_at: task.updated_at,
        checked_at: now,
      }));
      for (const chunk of sqlRowChunks(values)) {
        await db()
          .insertInto("automation_overdue_checks")
          .values(chunk)
          .onConflict((oc) =>
            oc.column("task_id").doUpdateSet((eb) => ({
              due_on: eb.ref("excluded.due_on"),
              task_updated_at: eb.ref("excluded.task_updated_at"),
              checked_at: eb.ref("excluded.checked_at"),
            })),
          )
          .execute();
      }
    },
  };
}

function parseMessage(json: string | null): AutomationQueueMessage | null {
  try {
    const message = JSON.parse(json ?? "");
    return message && typeof message === "object" ? (message as AutomationQueueMessage) : null;
  } catch {
    return null;
  }
}

/** The actions stored with a run; null for a run from before they were stored (the rule's own then apply). */
function parseActions(json: string | null): AutomationAction[] | null {
  if (!json) return null;
  try {
    const actions = JSON.parse(json);
    return Array.isArray(actions) ? (actions as AutomationAction[]) : null;
  } catch {
    return null;
  }
}

function triggerType(triggerJson: string): unknown {
  try {
    return JSON.parse(triggerJson)?.type;
  } catch {
    return undefined;
  }
}
