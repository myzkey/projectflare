/**
 * Generic webhook endpoints' and webhook events' rows and core's WebhookEndpoint / WebhookEndpointRecord /
 * WebhookEvent (and the summaries cut from it), for D1 and PostgreSQL alike (the same columns): the one place that
 * knows `webhook_endpoints`' and `webhook_events`' columns (snake_case, flags as 0/1). The endpoint's mapping and the
 * event's payload stay the JSON text they were stored as.
 */
import type { WebhookEndpointRecord } from "@projectflare/core/ports/generic-webhook";
import type {
  GitHubEventSummary,
  NewWebhookEvent,
  WebhookEndpoint,
  WebhookEvent,
  WebhookEventSummary,
  WebhookEventTransition,
} from "@projectflare/core/domain/webhook";
import type { Insertable, Updateable } from "kysely";
import { type Database, sqlTimestamp } from "../database";

type WebhookEndpointColumns = Database["webhook_endpoints"];
type WebhookEventColumns = Database["webhook_events"];

const flag = (value: number | string | boolean) => value === true || Number(value) === 1;

/** An endpoint as a read gives it. */
export type WebhookEndpointRow = {
  id: string;
  project_id: string;
  name: string;
  secret_hash: string;
  mapping_json: string | null;
  enabled: number | string | boolean;
  created_at: string;
  updated_at: string;
};

export const webhookEndpointColumns = [
  "id",
  "project_id",
  "name",
  "secret_hash",
  "mapping_json",
  "enabled",
  "created_at",
  "updated_at",
] as const;

export function webhookEndpointFromRow(row: WebhookEndpointRow): WebhookEndpoint {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    secretHash: row.secret_hash,
    mappingJson: row.mapping_json,
    enabled: flag(row.enabled),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** What the generic webhook checks a request against. */
export function webhookEndpointRecordFromRow(row: WebhookEndpointRow): WebhookEndpointRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    secretHash: row.secret_hash,
    mappingJson: row.mapping_json,
    enabled: flag(row.enabled),
  };
}

/** A new endpoint's columns; its times are the database's, as they have always been. */
export function webhookEndpointToRow(endpoint: WebhookEndpoint): Insertable<WebhookEndpointColumns> {
  return {
    id: endpoint.id,
    project_id: endpoint.projectId,
    name: endpoint.name,
    secret_hash: endpoint.secretHash,
    mapping_json: endpoint.mappingJson,
    enabled: endpoint.enabled ? 1 : 0,
  };
}

/** An event as a read gives it. */
export type WebhookEventRow = {
  id: string;
  project_id: string | null;
  source: string;
  scope: string;
  event_type: string;
  payload_json: string;
  status: string;
  error: string | null;
  task_id: string | null;
  created_at: string;
  processed_at: string | null;
};

export const webhookEventColumns = [
  "id",
  "project_id",
  "source",
  "scope",
  "event_type",
  "payload_json",
  "status",
  "error",
  "task_id",
  "created_at",
  "processed_at",
] as const;

export function webhookEventFromRow(row: WebhookEventRow): WebhookEvent {
  return {
    id: row.id,
    projectId: row.project_id,
    source: row.source,
    scope: row.scope,
    eventType: row.event_type,
    payloadJson: row.payload_json,
    status: row.status,
    error: row.error,
    taskId: row.task_id,
    createdAt: row.created_at,
    processedAt: row.processed_at,
  };
}

/** A new event's columns, received at `receivedAt`. */
export function newWebhookEventToRow(event: NewWebhookEvent): Insertable<WebhookEventColumns> {
  return {
    id: event.id,
    project_id: event.projectId,
    endpoint_id: event.endpointId,
    source: event.source,
    scope: event.scope,
    external_id: event.externalId,
    event_type: event.eventType,
    payload_json: event.payload,
    status: event.status,
    created_at: sqlTimestamp(event.receivedAt),
  };
}

/** The columns a transition writes. */
export function webhookEventTransitionToRow({ set }: WebhookEventTransition): Updateable<WebhookEventColumns> {
  return {
    status: set.status,
    ...(set.error !== undefined ? { error: set.error } : {}),
    ...(set.taskId !== undefined ? { task_id: set.taskId } : {}),
    ...(set.processedAt ? { processed_at: sqlTimestamp(set.processedAt) } : {}),
  };
}

export const webhookEventSummaryColumns = [
  "id",
  "source",
  "event_type",
  "status",
  "error",
  "task_id",
  "created_at",
  "processed_at",
] as const;

export function webhookEventSummaryFromRow(
  row: Pick<WebhookEventRow, (typeof webhookEventSummaryColumns)[number]>,
): WebhookEventSummary {
  return {
    id: row.id,
    source: row.source,
    eventType: row.event_type,
    status: row.status,
    error: row.error,
    taskId: row.task_id,
    createdAt: row.created_at,
    processedAt: row.processed_at,
  };
}

export const gitHubEventSummaryColumns = [
  "id",
  "project_id",
  "source",
  "event_type",
  "status",
  "created_at",
  "processed_at",
] as const;

export function gitHubEventSummaryFromRow(
  row: Pick<WebhookEventRow, (typeof gitHubEventSummaryColumns)[number]>,
): GitHubEventSummary {
  return {
    id: row.id,
    projectId: row.project_id,
    source: row.source,
    eventType: row.event_type,
    status: row.status,
    createdAt: row.created_at,
    processedAt: row.processed_at,
  };
}
