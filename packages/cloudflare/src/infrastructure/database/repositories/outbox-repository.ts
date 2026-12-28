import { outboxBackoffMs, outboxLeaseMs } from "@projectflare/core/domain/outbox";
import type { TaskEvent } from "@projectflare/core/domain/task-history";
import type { OutboxEntry, OutboxRepository } from "@projectflare/core/ports/outbox";
import { database, type SqlDatabase, sqlList, sqlRowChunks } from "../database";
import type { Env } from "../../cloudflare/env";
import { readTaskChangedPayload, taskChangedPayloadToJson } from "../../task-event-json";

/** One row per change: named after its first event, so the change's code can find it after the batch. */
const taskOutboxId = (events: TaskEvent[]) => (events.length ? `obx_${events[0].id}` : null);

/** The outbox row of a task change: none without events. */
function taskOutboxRow(events: TaskEvent[], now: string) {
  const id = taskOutboxId(events);
  if (!id) return null;
  const payload = taskChangedPayloadToJson({ projectId: events[0].projectId, taskId: events[0].taskId, events });
  return {
    id,
    type: "task.changed",
    payload_json: JSON.stringify(payload),
    created_at: now,
    available_at: now,
    attempts: 0,
  };
}

/** The outbox row of a task change, for the same batch as the change and its history: none without events. */
export function insertTaskOutbox(db: SqlDatabase["db"], events: TaskEvent[]) {
  return insertTaskOutboxes(db, [events]);
}

/** The outbox rows of several task changes (one each), as few inserts as D1's 100 parameters allow. */
export function insertTaskOutboxes(db: SqlDatabase["db"], changes: TaskEvent[][]) {
  const now = new Date().toISOString();
  const rows = changes.flatMap((events) => taskOutboxRow(events, now) ?? []);
  return sqlRowChunks(rows).map((chunk) => db.insertInto("outbox_messages").values(chunk));
}

/** A row's work: a `task.changed` row's payload read back, null for any other type. */
function outboxWork(type: string, payloadJson: string): OutboxEntry["work"] {
  if (type !== "task.changed") return null;
  try {
    return { type, ...readTaskChangedPayload(payloadJson) };
  } catch {
    return "unreadable";
  }
}

export function createOutboxRepository(env: Env) {
  const db = () => database(env).db;
  return {
    /** The id of the row a saved change's events were recorded under (`taskOutboxId`), or null for no events. */
    idOf: taskOutboxId,
    async find(id: string): Promise<OutboxEntry | null> {
      const row = await db()
        .selectFrom("outbox_messages")
        .select(["id", "type", "payload_json", "attempts", "processed_at"])
        .where("id", "=", id)
        .executeTakeFirst();
      if (!row) return null;
      return {
        id: row.id,
        attempts: Number(row.attempts),
        processedAt: row.processed_at,
        work: outboxWork(row.type, row.payload_json),
      };
    },
    async markDispatched(id: string, now = new Date()) {
      await db()
        .updateTable("outbox_messages")
        .set({ dispatched_at: now.toISOString(), last_error: null })
        .where("id", "=", id)
        .where("dispatched_at", "is", null)
        .execute();
    },
    /** The same for several rows sent together. */
    async markAllDispatched(ids: string[], now = new Date()) {
      if (!ids.length) return;
      const { db, dialect } = database(env);
      await db
        .updateTable("outbox_messages")
        .set({ dispatched_at: now.toISOString(), last_error: null })
        .where("id", "in", sqlList(dialect, ids))
        .where("dispatched_at", "is", null)
        .execute();
    },
    /** Could not be sent or handled: tried again by the cron after a wait. */
    async markAttemptFailed(id: string, error: string, now = new Date()) {
      const row = await db().selectFrom("outbox_messages").select("attempts").where("id", "=", id).executeTakeFirst();
      const attempts = Number(row?.attempts ?? 0) + 1;
      await db()
        .updateTable("outbox_messages")
        .set({
          attempts,
          dispatched_at: null,
          available_at: new Date(now.getTime() + outboxBackoffMs(attempts)).toISOString(),
          last_error: error.slice(0, 1000),
        })
        .where("id", "=", id)
        .where("processed_at", "is", null)
        .execute();
    },
    /** Takes the row to do its work: false when it is done, or another worker holds it. */
    async claim(id: string, now = new Date()) {
      const row = await db()
        .updateTable("outbox_messages")
        .set({ lease_until: new Date(now.getTime() + outboxLeaseMs).toISOString() })
        .where("id", "=", id)
        .where("processed_at", "is", null)
        .where((eb) => eb.or([eb("lease_until", "is", null), eb("lease_until", "<", now.toISOString())]))
        .returning("id")
        .executeTakeFirst();
      return Boolean(row);
    },
    async finish(id: string, now = new Date()) {
      await db()
        .updateTable("outbox_messages")
        .set({ processed_at: now.toISOString(), dispatched_at: now.toISOString(), lease_until: null, last_error: null })
        .where("id", "=", id)
        .execute();
    },
    /** Gives the row back after its work failed, for the next attempt. */
    async release(id: string, error: string) {
      await db()
        .updateTable("outbox_messages")
        .set({ lease_until: null, last_error: error.slice(0, 1000) })
        .where("id", "=", id)
        .execute();
    },
    /** Rows to send again: never sent, or failed, and due. */
    async listDue(now: Date, limit: number) {
      const rows = await db()
        .selectFrom("outbox_messages")
        .select("id")
        .where("dispatched_at", "is", null)
        .where("processed_at", "is", null)
        .where("available_at", "<=", now.toISOString())
        .orderBy("available_at")
        .orderBy("id")
        .limit(limit)
        .execute();
      return rows.map((row) => row.id);
    },
    async deleteProcessedBefore(before: Date) {
      await db().deleteFrom("outbox_messages").where("processed_at", "<", before.toISOString()).execute();
    },
  } satisfies OutboxRepository & { idOf: typeof taskOutboxId };
}
