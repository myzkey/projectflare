import { genericWebhookLimits } from "@projectflare/core/domain/webhook";
import { database, hasDatabase, sqlNow } from "../database";
import type { Env } from "../../cloudflare/env";

/** A webhook event as kept: what it was, how far it got. */
export type WebhookEventRow = {
  id: string;
  project_id: string | null;
  source: string;
  /** A generic endpoint's id; for GitHub, the organization of its own webhook URL, or "" (the installation's). */
  scope: string;
  event_type: string;
  payload_json: string;
  status: string;
  error: string | null;
  task_id: string | null;
  created_at: string;
  processed_at: string | null;
};

const columns = [
  "id",
  "project_id",
  "source",
  "scope",
  "event_type",
  "payload_json",
  "status",
  "error",
  "task_id",
  "created_at",
  "processed_at",
] as const;

/** The error of an event that could not be put on the queue when it came: the cron sends it again. */
export const queueSendFailed = "queue_send_failed";

/** The event type of a generic webhook's event. */
export const genericWebhookEventType = "generic.task.create";

/** Finished: a repeat of the same delivery does nothing. */
export const finishedWebhookStatuses = ["processed", "skipped"];

/** Not finished and not being handled: a consumer may take it (`received` is the status of rows before 0023). */
export const claimableWebhookStatuses = ["queued", "failed", "received"];

/**
 * How long a consumer holds an event it took (`processing`). Past it the event may be taken again, so one whose
 * consumer died is not stuck. Shorter than the queue's retries of a message that found the event taken
 * (30 s, doubling, at most 300 s, 5 times), so the last of them finds it free.
 */
export const webhookEventLeaseMs = 5 * 60 * 1000;

/**
 * Webhook events (GitHub, generic endpoints), each kept once per sender's id within its source and scope:
 * statuses queued → processing (a GitHub consumer took it) → processed / skipped / failed (with the error).
 */
export function createWebhookEventRepository(env: Env) {
  const db = () => database(env).db;
  const find = async (id: string) =>
    !hasDatabase(env)
      ? null
      : (((await db().selectFrom("webhook_events").select(columns).where("id", "=", id).executeTakeFirst()) as
          | WebhookEventRow
          | undefined) ?? null);
  return {
    find,
    /**
     * Keeps an event, once per `externalId` (none: always a new one). Gives the event to go on with: the new one,
     * or the one received before under that id (`repeat`), as it stands.
     */
    async receive(event: {
      id: string;
      source: string;
      scope: string;
      externalId: string | null;
      projectId: string | null;
      endpointId?: string | null;
      eventType: string;
      payload: string;
    }): Promise<{ event: WebhookEventRow | null; repeat: boolean }> {
      if (!hasDatabase(env)) return { event: null, repeat: false };
      const inserted = await db()
        .insertInto("webhook_events")
        .values({
          id: event.id,
          project_id: event.projectId,
          endpoint_id: event.endpointId ?? null,
          source: event.source,
          scope: event.scope,
          external_id: event.externalId,
          event_type: event.eventType,
          payload_json: event.payload,
          status: "queued",
        })
        .onConflict((oc) => oc.columns(["source", "scope", "external_id"]).doNothing())
        .returning("id")
        .executeTakeFirst();
      if (inserted) {
        if (event.endpointId) await trimEndpointEvents(event.endpointId);
        return { event: await find(event.id), repeat: false };
      }
      const earlier = (await db()
        .selectFrom("webhook_events")
        .select(columns)
        .where("source", "=", event.source)
        .where("scope", "=", event.scope)
        .where("external_id", "=", event.externalId)
        .executeTakeFirst()) as WebhookEventRow | undefined;
      return { event: earlier ?? null, repeat: true };
    },
    /** Queued again; not one a consumer is handling (it keeps its claim) or one already finished. */
    async markQueued(id: string) {
      if (!hasDatabase(env)) return;
      await db()
        .updateTable("webhook_events")
        .set({ status: "queued", error: null })
        .where("id", "=", id)
        .where("status", "in", claimableWebhookStatuses)
        .execute();
    },
    /**
     * Takes the event for one consumer, in one conditional UPDATE: true for the one that changed the row, false
     * when it is finished or another consumer holds it (and its lease has not run out). While `processing`,
     * `processed_at` is when it was taken; finishing or failing sets it again. Without a database: always true.
     */
    async claim(id: string, now = new Date()): Promise<boolean> {
      if (!hasDatabase(env)) return true;
      const expired = sqlNow(new Date(now.getTime() - webhookEventLeaseMs));
      const row = await db()
        .updateTable("webhook_events")
        .set({ status: "processing", processed_at: sqlNow(now) })
        .where("id", "=", id)
        .where((eb) =>
          eb.or([
            eb("status", "in", claimableWebhookStatuses),
            eb.and([eb("status", "=", "processing"), eb("processed_at", "<", expired)]),
          ]),
        )
        .returning("id")
        .executeTakeFirst();
      return Boolean(row);
    },
    async markFailed(id: string, error: string) {
      if (!hasDatabase(env)) return;
      await db()
        .updateTable("webhook_events")
        .set({ status: "failed", error: error.slice(0, 1000), processed_at: sqlNow() })
        .where("id", "=", id)
        .execute();
    },
    async markProcessed(id: string, taskId: string | null = null) {
      if (!hasDatabase(env)) return;
      await db()
        .updateTable("webhook_events")
        .set({ status: "processed", error: null, task_id: taskId, processed_at: sqlNow() })
        .where("id", "=", id)
        .execute();
    },
    /** A project's events, newest first, optionally of one status (failed ones, to retry). */
    async list(projectId: string, status: string | null, limit: number) {
      if (!hasDatabase(env)) return [];
      let query = db()
        .selectFrom("webhook_events")
        .select(["id", "source", "event_type", "status", "error", "task_id", "created_at", "processed_at"])
        .where("project_id", "=", projectId);
      if (status) query = query.where("status", "=", status);
      return query.orderBy("created_at", "desc").orderBy("id", "desc").limit(limit).execute();
    },
    async listUnsent(limit: number) {
      if (!hasDatabase(env)) return [];
      return db()
        .selectFrom("webhook_events")
        .select(["id", "project_id"])
        .where("source", "=", "github")
        .where("status", "=", "failed")
        .where("error", "=", queueSendFailed)
        .orderBy("created_at")
        .limit(limit)
        .execute();
    },
    /**
     * Events past their keeping (the hourly cron): finished ones before `finishedBefore` (their sender's id may then
     * be used again), failed or still queued ones before `unfinishedBefore`, and generic webhook events whose
     * endpoint is gone (deleted with its project).
     */
    async purge(input: { finishedBefore: Date; unfinishedBefore: Date }) {
      if (!hasDatabase(env)) return;
      await db()
        .deleteFrom("webhook_events")
        .where("status", "in", finishedWebhookStatuses)
        .where("created_at", "<", sqlNow(input.finishedBefore))
        .execute();
      await db()
        .deleteFrom("webhook_events")
        .where("status", "not in", finishedWebhookStatuses)
        .where("created_at", "<", sqlNow(input.unfinishedBefore))
        .execute();
      await db()
        .deleteFrom("webhook_events")
        .where("event_type", "=", genericWebhookEventType)
        .where("endpoint_id", "is", null)
        .execute();
    },
    /** An endpoint's events, when the endpoint is deleted: nothing it received stays behind. */
    async deleteByEndpoint(endpointId: string) {
      if (!hasDatabase(env)) return;
      await db().deleteFrom("webhook_events").where("endpoint_id", "=", endpointId).execute();
    },
  };

  /** Keeps at most `eventsPerEndpoint` events of an endpoint: the oldest past it are deleted. */
  async function trimEndpointEvents(endpointId: string) {
    const oldestKept = await db()
      .selectFrom("webhook_events")
      .select(["created_at", "id"])
      .where("endpoint_id", "=", endpointId)
      .orderBy("created_at", "desc")
      .orderBy("id", "desc")
      .limit(1)
      .offset(genericWebhookLimits.eventsPerEndpoint - 1)
      .executeTakeFirst();
    if (!oldestKept) return;
    await db()
      .deleteFrom("webhook_events")
      .where("endpoint_id", "=", endpointId)
      .where((eb) =>
        eb.or([
          eb("created_at", "<", oldestKept.created_at),
          eb.and([eb("created_at", "=", oldestKept.created_at), eb("id", "<", oldestKept.id)]),
        ]),
      )
      .execute();
  }
}
