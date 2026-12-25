import type { ProjectFlareQueueMessage } from "@projectflare/core/ports/queue";
import { database, hasDatabase } from "../database";
import type { Env } from "../../cloudflare/env";

/** A queue message as the consumer received it. */
type ReceivedMessage = { id: string; body: unknown; attempts: number };

/** What a message is about, to find it again: its type and the id it acts on. */
export function queueMessageTarget(body: unknown): { type: string | null; targetId: string | null } {
  const message = (body ?? {}) as Partial<ProjectFlareQueueMessage> & Record<string, unknown>;
  const type = typeof message.type === "string" ? message.type : null;
  const pick = (...keys: string[]) => {
    for (const key of keys) if (typeof message[key] === "string") return message[key] as string;
    return null;
  };
  return { type, targetId: pick("eventId", "taskId", "today", "projectId") };
}

/** Failed and dead queue messages, kept in the database (the queues keep them only for a while). */
export function createQueueFailureRepository(env: Env) {
  const db = () => database(env).db;
  const row = (queue: string, message: ReceivedMessage) => {
    const { type, targetId } = queueMessageTarget(message.body);
    return {
      message_id: message.id,
      queue,
      message_type: type,
      target_id: targetId,
      body_json: JSON.stringify(message.body ?? null),
    };
  };
  return {
    /** A failed attempt, with its error: the latest one is kept. */
    async recordFailure(queue: string, message: ReceivedMessage, error: string, now: string) {
      if (!hasDatabase(env)) return;
      await db()
        .insertInto("queue_failures")
        .values({ ...row(queue, message), error, attempts: message.attempts, last_failed_at: now })
        .onConflict((oc) =>
          oc.column("message_id").doUpdateSet({ error, attempts: message.attempts, last_failed_at: now }),
        )
        .execute();
    },
    /**
     * A message that used up its retries, received from the dead-letter queue. If it keeps its id there, the row
     * of its failures gets the time; otherwise it gets a row of its own (with no error).
     */
    async recordDeadLetter(queue: string, message: ReceivedMessage, now: string) {
      if (!hasDatabase(env)) return;
      await db()
        .insertInto("queue_failures")
        .values({ ...row(queue, message), dead_at: now })
        .onConflict((oc) => oc.column("message_id").doUpdateSet({ dead_at: now }))
        .execute();
    },
  };
}
