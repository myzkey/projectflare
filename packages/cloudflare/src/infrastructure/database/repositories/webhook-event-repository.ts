import type { WebhookEvent, WebhookEventSummary } from "@projectflare/core/domain/webhook";
import type { WebhookEventRepository } from "@projectflare/core/ports/webhook-events";
import { database, hasDatabase, sqlTimestamp } from "../database";
import type { Env } from "../../cloudflare/env";

/** A webhook event as kept (core's `WebhookEvent`). */
export type WebhookEventRow = WebhookEvent;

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

/**
 * Webhook events (GitHub, generic endpoints), each kept once per sender's id within its source and scope. Only
 * persistence: which status follows which, and when, comes from core (`WebhookEventTransition`), and every time
 * written is one the use case read from its clock (never the database's). Each transition is one
 * conditional UPDATE here, so of two consumers only one takes an event. Without a database nothing is kept.
 */
export function createWebhookEventRepository(env: Env): WebhookEventRepository {
  const db = () => database(env).db;
  const find = async (id: string) =>
    !hasDatabase(env)
      ? null
      : (((await db().selectFrom("webhook_events").select(columns).where("id", "=", id).executeTakeFirst()) as
          | WebhookEvent
          | undefined) ?? null);
  return {
    find,
    async insertOnce(event) {
      if (!hasDatabase(env)) return { event: null, repeat: false };
      const inserted = await db()
        .insertInto("webhook_events")
        .values({
          id: event.id,
          project_id: event.projectId,
          endpoint_id: event.endpointId,
          source: event.source,
          scope: event.scope,
          external_id: event.externalId,
          event_type: event.eventType,
          payload_json: event.payload,
          status: event.status,
          created_at: sqlTimestamp(event.receivedAt),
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
        .executeTakeFirst()) as WebhookEvent | undefined;
      return { event: earlier ?? null, repeat: true };
    },
    async transition(id, { set, when }) {
      if (!hasDatabase(env)) return false;
      let query = db()
        .updateTable("webhook_events")
        .set({
          status: set.status,
          ...(set.error !== undefined ? { error: set.error } : {}),
          ...(set.taskId !== undefined ? { task_id: set.taskId } : {}),
          ...(set.processedAt ? { processed_at: sqlTimestamp(set.processedAt) } : {}),
        })
        .where("id", "=", id);
      if (when) {
        const takenBefore = when.orProcessingTakenBefore;
        query = query.where((eb) =>
          takenBefore
            ? eb.or([
                eb("status", "in", when.statusIn),
                eb.and([eb("status", "=", "processing"), eb("processed_at", "<", sqlTimestamp(takenBefore))]),
              ])
            : eb("status", "in", when.statusIn),
        );
      }
      return Boolean(await query.returning("id").executeTakeFirst());
    },
    async listByProject(projectId, status, limit) {
      if (!hasDatabase(env)) return [];
      let query = db()
        .selectFrom("webhook_events")
        .select(["id", "source", "event_type", "status", "error", "task_id", "created_at", "processed_at"])
        .where("project_id", "=", projectId);
      if (status) query = query.where("status", "=", status);
      return (await query
        .orderBy("created_at", "desc")
        .orderBy("id", "desc")
        .limit(limit)
        .execute()) as WebhookEventSummary[];
    },
    async listBySource(projectId, source, limit) {
      if (!hasDatabase(env)) return [];
      return db()
        .selectFrom("webhook_events")
        .select(["id", "project_id", "source", "event_type", "status", "created_at", "processed_at"])
        .where("source", "=", source)
        .where("project_id", "=", projectId)
        .orderBy("created_at", "desc")
        .orderBy("id", "desc")
        .limit(limit)
        .execute();
    },
    async listOldest(filter, limit) {
      if (!hasDatabase(env)) return [];
      return (await db()
        .selectFrom("webhook_events")
        .select(columns)
        .where("source", "=", filter.source)
        .where("status", "=", filter.status)
        .where("error", "=", filter.error)
        .orderBy("created_at")
        .limit(limit)
        .execute()) as WebhookEvent[];
    },
    async trimEndpoint(endpointId, keep) {
      if (!hasDatabase(env)) return;
      const oldestKept = await db()
        .selectFrom("webhook_events")
        .select(["created_at", "id"])
        .where("endpoint_id", "=", endpointId)
        .orderBy("created_at", "desc")
        .orderBy("id", "desc")
        .limit(1)
        .offset(keep - 1)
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
    },
    async deleteReceivedBefore(before, statuses) {
      if (!hasDatabase(env)) return;
      await db()
        .deleteFrom("webhook_events")
        .where("status", "in" in statuses ? "in" : "not in", "in" in statuses ? statuses.in : statuses.notIn)
        .where("created_at", "<", sqlTimestamp(before))
        .execute();
    },
    async deleteWithoutEndpoint(eventType) {
      if (!hasDatabase(env)) return;
      await db()
        .deleteFrom("webhook_events")
        .where("event_type", "=", eventType)
        .where("endpoint_id", "is", null)
        .execute();
    },
    async deleteByEndpoint(endpointId) {
      if (!hasDatabase(env)) return;
      await db().deleteFrom("webhook_events").where("endpoint_id", "=", endpointId).execute();
    },
  };
}
