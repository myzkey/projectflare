import { sha256Hex, timingSafeEqual } from "@projectflare/core/domain/security";
import { genericWebhookEventType, storedGenericWebhookPayload } from "@projectflare/core/domain/webhook";
import type {
  GenericWebhookPorts,
  GenericWebhookTaskInput,
  WebhookEndpointRecord,
} from "@projectflare/core/ports/generic-webhook";
import type { Task } from "@projectflare/core/domain/task";
import { database, hasDatabase } from "../database";
import type { Env } from "../../cloudflare/env";
import { createD1TaskRepository } from "./task-repository";
import { createWebhookEventRepository } from "./webhook-event-repository";
import type { Clock } from "@projectflare/core/ports/clock";
import { systemClock } from "../../clock";

/**
 * `createTask` makes a task as the app does (history, automations, hooks, notification); the Worker passes it in,
 * so a webhook's task takes the same path as every other.
 */
export function createGenericWebhookPorts(
  env: Env,
  createTask: (input: GenericWebhookTaskInput) => Promise<Task>,
  clock: Clock = systemClock,
): GenericWebhookPorts {
  return {
    ids: {
      create: () => crypto.randomUUID(),
    },
    clock,
    tokens: {
      verify: async (token, hash) => timingSafeEqual(await sha256Hex(token), hash),
    },
    webhookEndpoints: {
      findById: async (id) => {
        if (!hasDatabase(env)) return null;
        return (
          ((await database(env)
            .db.selectFrom("webhook_endpoints")
            .selectAll()
            .where("id", "=", id)
            .limit(1)
            .executeTakeFirst()) as WebhookEndpointRecord | undefined) ?? null
        );
      },
      listByProjectId: async (projectId) => {
        if (!hasDatabase(env)) return [];
        return (await database(env)
          .db.selectFrom("webhook_endpoints")
          .selectAll()
          .where("project_id", "=", projectId)
          .execute()) as WebhookEndpointRecord[];
      },
    },
    webhookEvents: {
      receive: async (input) => {
        const events = createWebhookEventRepository(env, clock);
        const { event, repeat } = await events.receive({
          id: input.eventId,
          source: input.source ?? "generic_webhook",
          // Keys are the sender's own: unique within the endpoint.
          scope: input.endpointId,
          externalId: input.idempotencyKey,
          projectId: input.projectId,
          endpointId: input.endpointId,
          eventType: genericWebhookEventType,
          payload: storedGenericWebhookPayload(input.endpointId, input.payload),
        });
        return {
          eventId: event?.id ?? input.eventId,
          repeat,
          status: event?.status ?? "queued",
          taskId: event?.task_id ?? null,
        };
      },
      markProcessed: (eventId, taskId) => createWebhookEventRepository(env, clock).markProcessed(eventId, taskId),
      markFailed: (eventId, error) => createWebhookEventRepository(env, clock).markFailed(eventId, error),
    },
    tasks: {
      create: createTask,
      find: (taskId) => createD1TaskRepository(env).findById(taskId),
      createdBy: async (operationId, projectId) => {
        if (!hasDatabase(env)) return null;
        const row = await database(env)
          .db.selectFrom("task_events")
          .select("task_id")
          .where("operation_id", "=", operationId)
          .where("project_id", "=", projectId)
          .where("field", "=", "created")
          .limit(1)
          .executeTakeFirst();
        return row?.task_id ?? null;
      },
    },
  };
}
