import { database, hasDatabase, sqlNow } from "../database";
import type { Env } from "../../cloudflare/env";

/** A webhook event as kept: what it was, how far it got. */
export type WebhookEventRow = {
  id: string;
  project_id: string | null;
  source: string;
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

/** Finished: a repeat of the same delivery does nothing. */
export const finishedWebhookStatuses = ["processed", "skipped"];

/**
 * Webhook events (GitHub, generic endpoints), each kept once per sender's id within its source and scope:
 * statuses queued → processed / skipped / failed (with the error).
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
      if (inserted) return { event: await find(event.id), repeat: false };
      const earlier = (await db()
        .selectFrom("webhook_events")
        .select(columns)
        .where("source", "=", event.source)
        .where("scope", "=", event.scope)
        .where("external_id", "=", event.externalId)
        .executeTakeFirst()) as WebhookEventRow | undefined;
      return { event: earlier ?? null, repeat: true };
    },
    async markQueued(id: string) {
      if (!hasDatabase(env)) return;
      await db().updateTable("webhook_events").set({ status: "queued", error: null }).where("id", "=", id).execute();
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
    /** Finished events past their keeping: their sender's id may then be used again. */
    async deleteFinishedBefore(before: Date) {
      if (!hasDatabase(env)) return;
      await db()
        .deleteFrom("webhook_events")
        .where("status", "in", finishedWebhookStatuses)
        .where("created_at", "<", sqlNow(before))
        .execute();
    },
  };
}
