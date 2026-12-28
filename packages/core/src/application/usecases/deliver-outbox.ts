import { outboxRedeliveryLimit, outboxRetentionMs } from "../../domain/outbox";
import type { OutboxDispatchPorts, OutboxRepository } from "../../ports/outbox";
import type { OutboxQueueMessage } from "../../ports/queue";
import type { TaskFollowUpPorts } from "../../ports/task-flow";
import { runTaskFollowUpsUseCase } from "./task-follow-ups";

/**
 * The outbox of task changes (docs/architecture.md, "Task Outbox"): a saved change's follow-up work is written with
 * it as a row, sent on after the change (to the queue, or done here without one), done once, and sent again by the
 * cron when sending or doing it failed.
 */

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

const outboxMessage = (id: string): OutboxQueueMessage => ({ type: "outbox.dispatch", id });

/**
 * Sends the work of a saved change on. Never throws: the change is saved, and a row that could not be sent or done
 * is kept for the cron (`markAttemptFailed`). No id: nothing was recorded (no events, or the demo).
 */
export async function dispatchOutboxUseCase(id: string | null, ports: OutboxDispatchPorts): Promise<void> {
  if (!id) return;
  const { outbox, dispatch, log } = ports;
  try {
    if (dispatch.kind === "queue") {
      await dispatch.send(outboxMessage(id));
      await outbox.markDispatched(id);
    } else {
      await dispatch.process(id);
    }
  } catch (error) {
    log.error(`outbox ${id} not sent`, error);
    await outbox.markAttemptFailed(id, errorText(error)).catch((failure: unknown) => log.error(failure));
  }
}

/**
 * Sends the work of several saved changes on together: one queue batch per `batchSize` rows, marked sent with one
 * write; a batch that fails keeps each of its rows for the cron. Without a queue each is done here, one after
 * another, as `dispatchOutboxUseCase` does. Never throws.
 */
export async function dispatchOutboxesUseCase(ids: (string | null)[], ports: OutboxDispatchPorts): Promise<void> {
  const due = ids.filter((id): id is string => Boolean(id));
  const { outbox, dispatch, log } = ports;
  if (dispatch.kind === "inline") {
    for (const id of due) await dispatchOutboxUseCase(id, ports);
    return;
  }
  for (let start = 0; start < due.length; start += dispatch.batchSize) {
    const chunk = due.slice(start, start + dispatch.batchSize);
    try {
      await dispatch.sendBatch(chunk.map(outboxMessage));
      await outbox.markAllDispatched(chunk);
    } catch (error) {
      log.error(`outbox ${chunk.join(", ")} not sent`, error);
      for (const id of chunk) {
        await outbox.markAttemptFailed(id, errorText(error)).catch((failure: unknown) => log.error(failure));
      }
    }
  }
}

/**
 * Does a row's work, once: a row already done, or held by another worker, is left alone (a message sent twice, as
 * when the cron sends again one whose sending was not recorded). Throws when the work failed, after giving the row
 * back, so the queue tries it again.
 */
export async function processOutboxUseCase(
  id: string,
  ports: { outbox: Pick<OutboxRepository, "find" | "claim" | "finish" | "release">; followUps: TaskFollowUpPorts },
): Promise<void> {
  const { outbox } = ports;
  const entry = await outbox.find(id);
  if (!entry || entry.processedAt || !(await outbox.claim(id))) return;
  try {
    if (entry.work === "unreadable") throw new Error(`outbox ${id} payload unreadable`);
    if (entry.work?.type === "task.changed") {
      const { projectId, taskId, events } = entry.work;
      await runTaskFollowUpsUseCase({ id, projectId, taskId, events }, ports.followUps);
    }
    await outbox.finish(id);
  } catch (error) {
    await outbox.release(id, errorText(error));
    throw error;
  }
}

/**
 * Cron: sends again the rows not sent (or not done, without a queue) that are due, at most `limit`, oldest due
 * first, then deletes those done more than `outboxRetentionMs` ago.
 */
export async function redeliverOutboxUseCase(
  input: { now: Date; limit?: number },
  ports: OutboxDispatchPorts,
): Promise<void> {
  const { now, limit = outboxRedeliveryLimit } = input;
  for (const id of await ports.outbox.listDue(now, limit)) await dispatchOutboxUseCase(id, ports);
  await ports.outbox.deleteProcessedBefore(new Date(now.getTime() - outboxRetentionMs));
}
