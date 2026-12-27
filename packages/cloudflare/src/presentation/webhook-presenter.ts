/**
 * How HTTP shows generic webhook endpoints and webhook events: core's PublicWebhookEndpoint, WebhookEventSummary and
 * GitHubEventSummary as the JSON clients have always read (snake_case keys, which `json()` turns into camelCase on the
 * way out, as it does for every answer; an endpoint's `enabled` as 0 or 1). The one place that knows this shape. An
 * endpoint never carries its secret's hash: there is nothing a client could do with it.
 */
import type { GitHubEventSummary, PublicWebhookEndpoint, WebhookEventSummary } from "@projectflare/core/domain/webhook";

export type WebhookEndpointJson = {
  id: string;
  project_id: string;
  name: string;
  mapping_json: string | null;
  enabled: 0 | 1;
  created_at: string;
  updated_at: string;
  /** Only when it is made: its token, shown once, and the URL to send to. */
  token?: string;
  endpoint_url?: string;
};

export function presentWebhookEndpoint(endpoint: PublicWebhookEndpoint): WebhookEndpointJson {
  return {
    id: endpoint.id,
    project_id: endpoint.projectId,
    name: endpoint.name,
    mapping_json: endpoint.mappingJson,
    enabled: endpoint.enabled ? 1 : 0,
    created_at: endpoint.createdAt,
    updated_at: endpoint.updatedAt,
    ...(endpoint.token === undefined ? {} : { token: endpoint.token }),
    ...(endpoint.endpointUrl === undefined ? {} : { endpoint_url: endpoint.endpointUrl }),
  };
}

export function presentWebhookEndpoints(endpoints: PublicWebhookEndpoint[]): WebhookEndpointJson[] {
  return endpoints.map(presentWebhookEndpoint);
}

export function presentWebhookEventSummaries(events: WebhookEventSummary[]) {
  return events.map((event) => ({
    id: event.id,
    source: event.source,
    event_type: event.eventType,
    status: event.status,
    error: event.error,
    task_id: event.taskId,
    created_at: event.createdAt,
    processed_at: event.processedAt,
  }));
}

export function presentGitHubEventSummaries(events: GitHubEventSummary[]) {
  return events.map((event) => ({
    id: event.id,
    project_id: event.projectId,
    source: event.source,
    event_type: event.eventType,
    status: event.status,
    created_at: event.createdAt,
    processed_at: event.processedAt,
  }));
}
