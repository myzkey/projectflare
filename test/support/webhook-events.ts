import {
  applyWebhookEventTransition,
  type NewWebhookEvent,
  type WebhookEvent,
} from "../../packages/core/src/domain/webhook";
import type { WebhookEventRepository } from "../../packages/core/src/ports/webhook-events";

/** A kept event with the given fields; the rest as a new, queued GitHub event. */
export function storedWebhookEvent(fields: Partial<WebhookEvent> = {}): WebhookEvent {
  return {
    id: "evt_1",
    project_id: "project_1",
    source: "github",
    scope: "",
    event_type: "issues.opened",
    payload_json: "{}",
    status: "queued",
    error: null,
    task_id: null,
    created_at: "2026-12-01 00:00:00",
    processed_at: null,
    ...fields,
  };
}

/**
 * Webhook events in memory, as the database keeps them: once per sender's id within source and scope, each change
 * made only when its condition holds (`applyWebhookEventTransition`, the rules the SQL repositories follow).
 */
export function createInMemoryWebhookEventRepository(initial: WebhookEvent[] = []) {
  const events = new Map(initial.map((event) => [event.id, { ...event }]));
  const keys = new Map<string, string>();
  const endpoints = new Map<string, string | null>();
  let sequence = 0;
  const repository: WebhookEventRepository = {
    find: async (id) => {
      const event = events.get(id);
      return event ? { ...event } : null;
    },
    insertOnce: async (input: NewWebhookEvent) => {
      const key = input.externalId === null ? null : `${input.source} ${input.scope} ${input.externalId}`;
      const earlier = key ? keys.get(key) : undefined;
      if (earlier) return { event: { ...events.get(earlier)! }, repeat: true };
      sequence += 1;
      const event = storedWebhookEvent({
        id: input.id,
        project_id: input.projectId,
        source: input.source,
        scope: input.scope,
        event_type: input.eventType,
        payload_json: input.payload,
        status: input.status,
        created_at: `2026-12-01 00:00:${String(sequence).padStart(2, "0")}`,
      });
      events.set(event.id, event);
      endpoints.set(event.id, input.endpointId);
      if (key) keys.set(key, event.id);
      return { event: { ...event }, repeat: false };
    },
    transition: async (id, transition) => {
      const event = events.get(id);
      const next = event ? applyWebhookEventTransition(event, transition) : null;
      if (!next) return false;
      events.set(id, next);
      return true;
    },
    listByProject: async (projectId, status, limit) =>
      [...events.values()]
        .filter((event) => event.project_id === projectId && (!status || event.status === status))
        .sort((a, b) =>
          a.created_at === b.created_at ? b.id.localeCompare(a.id) : b.created_at.localeCompare(a.created_at),
        )
        .slice(0, limit),
    listBySource: async (projectId, source, limit) =>
      [...events.values()]
        .filter((event) => event.project_id === projectId && event.source === source)
        .sort((a, b) =>
          a.created_at === b.created_at ? b.id.localeCompare(a.id) : b.created_at.localeCompare(a.created_at),
        )
        .slice(0, limit)
        .map(({ id, project_id, source, event_type, status, created_at, processed_at }) => ({
          id,
          project_id,
          source,
          event_type,
          status,
          created_at,
          processed_at,
        })),
    listOldest: async (filter, limit) =>
      [...events.values()]
        .filter(
          (event) => event.source === filter.source && event.status === filter.status && event.error === filter.error,
        )
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .slice(0, limit),
    trimEndpoint: async (endpointId, keep) => {
      const ofEndpoint = [...events.values()]
        .filter((event) => endpoints.get(event.id) === endpointId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      for (const event of ofEndpoint.slice(keep)) events.delete(event.id);
    },
    deleteReceivedBefore: async (before, statuses) => {
      for (const event of events.values()) {
        const listed = "in" in statuses ? statuses.in.includes(event.status) : !statuses.notIn.includes(event.status);
        if (listed && new Date(`${event.created_at.replace(" ", "T")}Z`) < new Date(before)) events.delete(event.id);
      }
    },
    deleteWithoutEndpoint: async (eventType) => {
      for (const event of events.values()) {
        if (event.event_type === eventType && !endpoints.get(event.id)) events.delete(event.id);
      }
    },
    deleteByEndpoint: async (endpointId) => {
      for (const event of events.values()) if (endpoints.get(event.id) === endpointId) events.delete(event.id);
    },
  };
  return { repository, events };
}
