import { sha256Hex, timingSafeEqual } from "@projectflare/core/domain/security";
import type { GenericWebhookPorts, GenericWebhookTaskInput } from "@projectflare/core/ports/generic-webhook";
import type { Task } from "@projectflare/core/domain/task";
import { database } from "../database";
import type { Env } from "../../cloudflare/env";
import { createD1TaskRepository } from "./task-repository";
import { createWebhookEventRepository } from "./webhook-event-repository";
import type { Clock } from "@projectflare/core/ports/clock";
import { systemClock } from "../../clock";
import { webhookEndpointColumns, webhookEndpointRecordFromRow, type WebhookEndpointRow } from "./webhook-mapper";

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
        const row = (await database(env)
          .db.selectFrom("webhook_endpoints")
          .select(webhookEndpointColumns)
          .where("id", "=", id)
          .limit(1)
          .executeTakeFirst()) as WebhookEndpointRow | undefined;
        return row ? webhookEndpointRecordFromRow(row) : null;
      },
      listByProjectId: async (projectId) => {
        const rows = (await database(env)
          .db.selectFrom("webhook_endpoints")
          .select(webhookEndpointColumns)
          .where("project_id", "=", projectId)
          .execute()) as WebhookEndpointRow[];
        return rows.map(webhookEndpointRecordFromRow);
      },
    },
    webhookEvents: createWebhookEventRepository(env),
    tasks: {
      create: createTask,
      find: (taskId) => createD1TaskRepository(env).findById(taskId),
      createdBy: async (operationId, projectId) => {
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
