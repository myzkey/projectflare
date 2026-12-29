/**
 * The Worker's queue consumer (worker.ts `queue`): GitHub events, the outbox, automation runs and recurring tasks,
 * and the dead-letter queue's messages, which are recorded.
 */
import { instanceWritableUseCase } from "@projectflare/core/application/usecases/manage-instance";
import { readOnlyQueueAction } from "@projectflare/core/domain/instance";
import { WebhookEventBusyError } from "@projectflare/core/domain/webhook";
import { createQueueFailureRepository, instanceStatePorts } from "../../infrastructure/adapters";
import type { Env, QueuedMessage } from "../../infrastructure/cloudflare/env";
import { notifyProject } from "../actions";
import { evaluateQueuedAutomations } from "../automation/automation-runner";
import { runRecurrence } from "../automation/recurrence-runner";
import { processOutbox } from "../automation/task-flow";
import { processGitHubQueueMessage } from "./webhook-intake";

/**
 * Each message is handled on its own: one that fails is retried by itself (with a growing delay) and the others
 * are acknowledged. A message of a type this Worker does not know (sent by a newer one, during a rollout or before a
 * rollback) is not dropped: it waits longer between tries, so the newer version can take it once it runs everywhere,
 * and once its retries are used up it goes to the dead-letter queue, whose consumer records it (docs/updates.md).
 */
export async function handleQueue(batch: MessageBatch<QueuedMessage>, env: Env): Promise<void> {
  const failures = createQueueFailureRepository(env);
  if (isDeadLetterQueue(batch.queue)) {
    for (const message of batch.messages) {
      try {
        await failures.recordDeadLetter(batch.queue, message, new Date().toISOString());
        // The message itself is in queue_failures: it can hold a webhook's whole payload, which logs should not.
        console.error(`dead letter ${message.id}: ${message.body?.type}`);
        message.ack();
      } catch (error) {
        console.error(error);
        message.retry();
      }
    }
    return;
  }
  const writable = await instanceWritableUseCase(instanceStatePorts(env));
  for (const message of batch.messages) {
    if (!writable) {
      // Work the database still holds is redone after read-only ends; the rest waits in the queue.
      const action = readOnlyQueueAction(message.body?.type);
      if (action.ack) message.ack();
      else message.retry({ delaySeconds: action.retryDelaySeconds });
      continue;
    }
    try {
      await handleQueueMessage(env, message.body);
      message.ack();
    } catch (error) {
      if (error instanceof WebhookEventBusyError) {
        message.retry({ delaySeconds: Math.min(300, 15 * 2 ** message.attempts) });
        continue;
      }
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`queue message ${message.id} failed: ${reason}`);
      message.retry({
        delaySeconds: error instanceof UnknownQueueMessage ? 900 : Math.min(300, 15 * 2 ** message.attempts),
      });
      // Kept with its error, to find what failed; recording it must not stop the batch.
      await failures
        .recordFailure(batch.queue, message, reason.slice(0, 1000), new Date().toISOString())
        .catch((recordError: unknown) => console.error(recordError));
    }
  }
}

/** The dead-letter queue is the events queue's name with "-dlq" (wrangler.toml, scripts/cloudflare). */
function isDeadLetterQueue(queue: string) {
  return queue.endsWith("-dlq");
}

/** The fields each type needs, checked before it is handled: a message without them fails (and ends in the DLQ). */
const requiredQueueFields: Record<QueuedMessage["type"], string[]> = {
  "github.webhook": ["eventId", "eventName"],
  "generic.task.created": ["projectId"],
  "automation.overdue_scan": ["today"],
  "automation.evaluate": ["projectId", "taskId"],
  "outbox.dispatch": ["id"],
  "recurrence.run": ["recurrenceId", "occurrenceDate"],
};

function checkQueueMessage(body: QueuedMessage) {
  const message = body as unknown as Record<string, unknown>;
  const fields = requiredQueueFields[body?.type];
  if (!fields) return;
  const missing = fields.filter((field) => typeof message[field] !== "string" || !message[field]);
  if (body.type === "automation.evaluate" && typeof body.trigger?.kind !== "string") missing.push("trigger");
  if (body.type === "automation.overdue_scan" && typeof body.after?.id !== "string") missing.push("after");
  if (missing.length) throw new Error(`invalid ${body.type} message: missing ${missing.join(", ")}`);
}

/** A message from another version of the Worker (its type is not one this version handles). */
class UnknownQueueMessage extends Error {
  constructor(type: string) {
    super(`unknown queue message type: ${type}`);
  }
}

async function handleQueueMessage(env: Env, body: QueuedMessage): Promise<void> {
  checkQueueMessage(body);
  switch (body?.type) {
    case "github.webhook":
      return processGitHubQueueMessage(env, body);
    case "outbox.dispatch":
      return processOutbox(env, body.id);
    case "generic.task.created":
      // No longer sent (a webhook's task is notified as any new task): kept for one release, for messages
      // still in the queue during the deploy.
      return notifyProject(env, body.projectId, {
        title: "Webhook task created",
        body: `A ${body.source || "generic"} webhook created a task.`,
        source: "generic_webhook",
      });
    case "automation.overdue_scan":
      // No longer sent (one cron pass is bounded, and the next one goes on with what it left): kept for one
      // release, for messages still in the queue during the deploy. The next pass reaches those tasks.
      return;
    case "automation.evaluate":
      // Finished runs and actions are recorded, so a retry only runs what is left.
      return evaluateQueuedAutomations(env, body);
    case "recurrence.run":
      // The occurrence's run is recorded first: a message handled twice makes one task.
      return runRecurrence(env, body);
    default:
      throw new UnknownQueueMessage(String((body as { type?: unknown }).type));
  }
}
