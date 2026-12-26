import { createApiToken, sha256Hex } from "@projectflare/core/domain/security";
import type { WebhookEndpoint } from "@projectflare/core/domain/webhook";
import type { WebhookEndpointStore, WebhookEndpointUseCasePorts } from "@projectflare/core/ports/webhook-endpoints";
import { database, hasDatabase } from "../database";
import type { Env } from "../../cloudflare/env";
import { createWebhookEventRepository } from "./webhook-event-repository";

export function createWebhookEndpointUseCasePorts(env: Env): WebhookEndpointUseCasePorts {
  return {
    ids: { create: () => crypto.randomUUID() },
    clock: { now: () => new Date().toISOString() },
    tokens: {
      create: createApiToken,
      hash: sha256Hex,
    },
    webhookEndpoints: createD1WebhookEndpointStore(env),
  };
}

export function createD1WebhookEndpointStore(env: Env): WebhookEndpointStore {
  return {
    listByProject: async (projectId) => {
      if (!hasDatabase(env)) return [];
      return (await database(env)
        .db.selectFrom("webhook_endpoints")
        .select(["id", "project_id", "name", "secret_hash", "mapping_json", "enabled", "created_at", "updated_at"])
        .where("project_id", "=", projectId)
        .orderBy("created_at", "desc")
        .orderBy("id", "desc")
        .execute()) as WebhookEndpoint[];
    },
    delete: async (projectId, id) => {
      if (!hasDatabase(env)) return false;
      const endpoint = await database(env)
        .db.selectFrom("webhook_endpoints")
        .select("id")
        .where("id", "=", id)
        .where("project_id", "=", projectId)
        .executeTakeFirst();
      if (!endpoint) return false;
      // Its events go with it (the schema would only unlink them); the cron removes any left over.
      await createWebhookEventRepository(env).deleteByEndpoint(id);
      const deleted = await database(env)
        .db.deleteFrom("webhook_endpoints")
        .where("id", "=", id)
        .where("project_id", "=", projectId)
        .returning("id")
        .execute();
      return deleted.length > 0;
    },
    create: async (endpoint) => {
      if (!hasDatabase(env)) return;
      await database(env)
        .db.insertInto("webhook_endpoints")
        .values({
          id: endpoint.id,
          project_id: endpoint.project_id,
          name: endpoint.name,
          secret_hash: endpoint.secret_hash,
          mapping_json: endpoint.mapping_json,
          enabled: endpoint.enabled,
        })
        .execute();
    },
  };
}
