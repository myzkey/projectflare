/**
 * Recurring tasks (docs/recurring-tasks.md): the hourly cron finds the occurrences that are due and sends one
 * queue message each (or makes them here without a queue); the message makes the task, at most once.
 */
import {
  findDueRecurrencesUseCase,
  runRecurrenceUseCase,
} from "@projectflare/core/application/usecases/manage-recurrences";
import type { RecurrenceQueueMessage } from "@projectflare/core/ports/queue";
import type { RecurrenceRunPorts } from "@projectflare/core/ports/recurrences";
import type { Env } from "../../infrastructure/cloudflare/env";
import { hasDatabase } from "../../infrastructure/database/database";
import { createOutboxRepository } from "../../infrastructure/database/repositories/outbox-repository";
import { createRecurrenceUseCasePorts } from "../../infrastructure/database/repositories/recurrence-repository";
import { createTaskUseCasePorts } from "../../infrastructure/database/repositories/task-repository";
import { dispatchOutbox } from "./task-flow";

function recurrenceRunPorts(env: Env): RecurrenceRunPorts {
  return {
    ...createRecurrenceUseCasePorts(env),
    tasks: createTaskUseCasePorts(env),
    followUps: { request: (events) => dispatchOutbox(env, createOutboxRepository(env).idOf(events)) },
  };
}

/** Makes the task of one occurrence. Throws when it failed and should be tried again. */
export function runRecurrence(env: Env, message: RecurrenceQueueMessage) {
  return runRecurrenceUseCase(message, recurrenceRunPorts(env));
}

/** Cron: the occurrences that are due, one message each. */
export async function runDueRecurrences(env: Env) {
  if (!hasDatabase(env)) return;
  const messages = await findDueRecurrencesUseCase(createRecurrenceUseCasePorts(env));
  const queue = env.PROJECTFLARE_QUEUE;
  if (queue) {
    // A queue takes at most 100 messages a batch.
    for (let start = 0; start < messages.length; start += 100) {
      await queue.sendBatch(messages.slice(start, start + 100).map((body) => ({ body })));
    }
    return;
  }
  for (const message of messages) {
    await runRecurrence(env, message).catch((error: unknown) => console.error(error));
  }
}
