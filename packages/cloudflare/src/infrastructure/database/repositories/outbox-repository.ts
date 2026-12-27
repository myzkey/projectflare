import type { TaskEvent } from "@projectflare/core/domain/task-history";
import { database, hasDatabase, type SqlDatabase } from "../database";
import type { Env } from "../../cloudflare/env";

/** The work that follows a saved task change: its events, in the order they were recorded. */
export type TaskChangedPayload = { projectId: string; taskId: string; events: TaskEvent[] };

export type OutboxRow = {
  id: string;
  type: string;
  payload_json: string;
  attempts: number;
  dispatched_at: string | null;
  processed_at: string | null;
};

/** One row per change: named after its first event, so the change's code can find it after the batch. */
export const taskOutboxId = (events: TaskEvent[]) => (events.length ? `obx_${events[0].id}` : null);

/** The outbox row of a task change, for the same batch as the change and its history: none without events. */
export function insertTaskOutbox(db: SqlDatabase["db"], events: TaskEvent[]) {
  const id = taskOutboxId(events);
  if (!id) return [];
  const now = new Date().toISOString();
  const payload: TaskChangedPayload = { projectId: events[0].project_id, taskId: events[0].task_id, events };
  return [
    db.insertInto("outbox_messages").values({
      id,
      type: "task.changed",
      payload_json: JSON.stringify(payload),
      created_at: now,
      available_at: now,
      attempts: 0,
    }),
  ];
}

/** How long a worker holds a row it is working on before another may take it. */
export const outboxLeaseMs = 15 * 60 * 1000;

/** The wait before a row that could not be sent or handled is tried again: longer with each attempt, at most a day. */
export const outboxBackoffMs = (attempts: number) => Math.min(60_000 * 2 ** Math.max(attempts - 1, 0), 86_400_000);

export function createOutboxRepository(env: Env) {
  const db = () => database(env).db;
  return {
    /** The id of the row a saved change's events were recorded under (`taskOutboxId`), or null for no events. */
    idOf: taskOutboxId,
    async find(id: string): Promise<OutboxRow | null> {
      if (!hasDatabase(env)) return null;
      const row = await db()
        .selectFrom("outbox_messages")
        .select(["id", "type", "payload_json", "attempts", "dispatched_at", "processed_at"])
        .where("id", "=", id)
        .executeTakeFirst();
      return row ? { ...row, attempts: Number(row.attempts) } : null;
    },
    async markDispatched(id: string, now = new Date()) {
      await db()
        .updateTable("outbox_messages")
        .set({ dispatched_at: now.toISOString(), last_error: null })
        .where("id", "=", id)
        .where("dispatched_at", "is", null)
        .execute();
    },
    /** Could not be sent or handled: tried again by the cron after a wait. */
    async markAttemptFailed(id: string, error: string, now = new Date()) {
      const row = await this.find(id);
      const attempts = (row?.attempts ?? 0) + 1;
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
      if (!hasDatabase(env)) return [];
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
      if (!hasDatabase(env)) return;
      await db().deleteFrom("outbox_messages").where("processed_at", "<", before.toISOString()).execute();
    },
  };
}
