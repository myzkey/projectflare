import { sha256Hex, timingSafeEqual } from "@projectflare/core/domain/security";
import type {
  GenericWebhookPorts,
  GenericWebhookTaskInput,
  WebhookEndpointRecord,
} from "@projectflare/core/ports/generic-webhook";
import type { Task } from "@projectflare/core/domain/task";
import { database, hasDatabase } from "../database";
import type { Env } from "../../cloudflare/env";

/**
 * `createTask` makes a task as the app does (history, automations, hooks, notification); the Worker passes it in,
 * so a webhook's task takes the same path as every other.
 */
export function createGenericWebhookPorts(
  env: Env,
  createTask: (input: GenericWebhookTaskInput) => Promise<Task>,
): GenericWebhookPorts {
  return {
    ids: {
      create: () => crypto.randomUUID(),
    },
    clock: {
      now: () => new Date().toISOString(),
    },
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
      recordGenericTaskCreated: async (input) => {
        if (!hasDatabase(env)) return;
        await database(env)
          .db.insertInto("webhook_events")
          .values({
            id: input.eventId,
            project_id: input.projectId,
            source: input.source as string,
            event_type: "generic.task.create",
            payload_json: JSON.stringify({ endpointId: input.endpointId, payload: input.payload }),
          })
          .execute();
      },
    },
    tasks: {
      create: createTask,
    },
  };
}
