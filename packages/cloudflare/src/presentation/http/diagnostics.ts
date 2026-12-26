/**
 * GET /api/system/diagnostics: what an operator needs to see how an instance is doing, without reading its content
 * (docs/operations.md, "Monitoring"). Counts, states, versions and error codes only: no titles, bodies, emails,
 * tokens, secrets or request bodies. For the installation's admins, and in managed mode for the control plane (its
 * provisioning secret).
 */
import type { Env } from "../../infrastructure/cloudflare/env";
import { isManagedMode } from "../../infrastructure/cloudflare/env";
import { managedStatus } from "../../infrastructure/cloudflare/identity/managed-user";
import { database, hasDatabase } from "../../infrastructure/database/database";
import { latestMigration } from "../../infrastructure/database/repositories/lookups";
import { expectedMigrations } from "../../infrastructure/database/schema";
import { readiness } from "./health";

const day = 24 * 60 * 60 * 1000;

async function counts(env: Env, now: Date) {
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

export async function diagnostics(env: Env, now = new Date()) {
  const ready = await readiness(env);
  const base = {
    generatedAt: now.toISOString(),
    version: env.APP_VERSION ?? "dev",
    build: env.BUILD_ID ?? null,
    release: env.RELEASE_TAG ?? null,
    commit: env.SOURCE_COMMIT ?? null,
    channel: env.UPDATE_CHANNEL ?? null,
    authMode: isManagedMode(env) ? "managed" : "access",
    managed: isManagedMode(env) ? await managedStatus(env) : null,
    readiness: ready,
    bindings: { db: hasDatabase(env), files: Boolean(env.FILES), queue: Boolean(env.PROJECTFLARE_QUEUE) },
    telemetry: "none",
  };
  if (!hasDatabase(env) || ready.checks.database !== "ok") {
    return { ...base, migration: null, work: null };
  }
  const dialect = env.SQL?.dialect === "postgres" || env.DATABASE_DRIVER === "postgres" ? "postgres" : "sqlite";
  return {
    ...base,
    migration: { latest: await latestMigration(env).catch(() => null), expected: expectedMigrations[dialect] },
    work: await counts(env, now).catch(() => null),
  };
}
