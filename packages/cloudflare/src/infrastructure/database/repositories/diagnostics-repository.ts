import { database } from "../database";
import type { Env } from "../../cloudflare/env";

const day = 24 * 60 * 60 * 1000;

/**
 * The counts behind GET /api/system/diagnostics (presentation/http/diagnostics.ts): pending and stuck background work,
 * failures, the last system update. Counts, states, versions and action names only, never content.
 */
export function createDiagnosticsRepository(env: Env) {
  return { workCounts: (now: Date) => workCounts(env, now) };
}

async function workCounts(env: Env, now: Date) {
  const { db } = database(env);
  const since = new Date(now.getTime() - day).toISOString();
  const nowText = now.toISOString();
  const count = async (query: Promise<{ count: number | string | bigint } | undefined>) =>
    Number((await query)?.count ?? 0);
  const countAll = { count: db.fn.countAll<number>() };

  const [outboxPending, outboxRetrying, oldestOutbox] = await Promise.all([
    count(
      db
        .selectFrom("outbox_messages")
        .select(countAll.count.as("count"))
        .where("processed_at", "is", null)
        .executeTakeFirst(),
    ),
    count(
      db
        .selectFrom("outbox_messages")
        .select(countAll.count.as("count"))
        .where("processed_at", "is", null)
        .where("attempts", ">", 0)
        .executeTakeFirst(),
    ),
    db
      .selectFrom("outbox_messages")
      .select((eb) => eb.fn.min("available_at").as("oldest"))
      .where("processed_at", "is", null)
      .executeTakeFirst(),
  ]);
  const [automationRunning, automationStalled, automationFailed] = await Promise.all([
    count(
      db
        .selectFrom("automation_runs")
        .select(countAll.count.as("count"))
        .where("status", "=", "running")
        .executeTakeFirst(),
    ),
    count(
      db
        .selectFrom("automation_runs")
        .select(countAll.count.as("count"))
        .where("status", "=", "running")
        .where("lease_expires_at", "<", nowText)
        .executeTakeFirst(),
    ),
    count(
      db
        .selectFrom("automation_runs")
        .select(countAll.count.as("count"))
        .where("status", "=", "failed")
        .where("finished_at", ">=", since)
        .executeTakeFirst(),
    ),
  ]);
  const [queueDead, queueRetrying, webhooksFailed, recurrencesFailed] = await Promise.all([
    count(
      db
        .selectFrom("queue_failures")
        .select(countAll.count.as("count"))
        .where("dead_at", "is not", null)
        .executeTakeFirst(),
    ),
    count(
      db
        .selectFrom("queue_failures")
        .select(countAll.count.as("count"))
        .where("dead_at", "is", null)
        .executeTakeFirst(),
    ),
    count(
      db
        .selectFrom("webhook_events")
        .select(countAll.count.as("count"))
        .where("status", "=", "failed")
        .executeTakeFirst(),
    ),
    count(
      db
        .selectFrom("task_recurrence_runs")
        .select(countAll.count.as("count"))
        .where("status", "=", "failed")
        .executeTakeFirst(),
    ),
  ]);
  // Failures in the last day by action: the action names, never their targets or metadata.
  const failures = await db
    .selectFrom("audit_logs")
    .select(["action", (eb) => eb.fn.countAll<number>().as("count")])
    .where("outcome", "=", "failure")
    .where("created_at", ">=", since.replace("T", " ").slice(0, 19))
    .groupBy("action")
    .orderBy("action")
    .execute();
  const update = await db
    .selectFrom("system_updates")
    .select(["tag", "status", "requested_at", "finished_at"])
    .orderBy("requested_at", "desc")
    .limit(1)
    .executeTakeFirst();

  return {
    outbox: { pending: outboxPending, retrying: outboxRetrying, oldestPendingAt: oldestOutbox?.oldest ?? null },
    automations: { running: automationRunning, stalled: automationStalled, failedLastDay: automationFailed },
    queue: { retrying: queueRetrying, dead: queueDead },
    webhooks: { failed: webhooksFailed },
    recurrences: { failedRuns: recurrencesFailed },
    auditFailuresLastDay: failures.map((row) => ({ action: row.action, count: Number(row.count) })),
    lastUpdate: update
      ? { tag: update.tag, status: update.status, requestedAt: update.requested_at, finishedAt: update.finished_at }
      : null,
  };
}
