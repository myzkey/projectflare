import type {
  GitHubEventSummary,
  NewWebhookEvent,
  WebhookEvent,
  WebhookEventSummary,
  WebhookEventTransition,
} from "../domain/webhook";
import type { Clock } from "./clock";
import type { GitHubQueueMessage } from "./queue";

/**
 * Where webhook events (GitHub, generic endpoints) are kept. Persistence only: which status follows which, and when,
 * is the domain's (`WebhookEventTransition`, domain/webhook.ts); the repository applies each change as one atomic
 * write. Times are the use case's (its clock), never the database's. Without storage (the demo) nothing is kept: `insertOnce` gives no event, `find` none, `transition` false.
 */
export type WebhookEventRepository = {
  find(id: string): Promise<WebhookEvent | null>;
  /**
   * Keeps the event once per `externalId` within its source and scope (none: always a new one), atomically: of two
   * deliveries under one id, one is kept. Gives the event to go on with: the new one, or the one kept before under
   * that id (`repeat`), as it stands.
   */
  insertOnce(event: NewWebhookEvent): Promise<{ event: WebhookEvent | null; repeat: boolean }>;
  /**
   * Applies the transition in one conditional write: true when it changed the event, false when the event is gone or
   * its condition (`when`) no longer holds, so of two callers only one takes an event.
   */
  transition(id: string, transition: WebhookEventTransition): Promise<boolean>;
  /** A project's events, newest first, optionally of one status. */
  listByProject(projectId: string, status: string | null, limit: number): Promise<WebhookEventSummary[]>;
  /** A project's events from one source, newest first, without their payload. */
  listBySource(projectId: string, source: string, limit: number): Promise<GitHubEventSummary[]>;
  /** The oldest events of a source with that status and error, oldest first. */
  listOldest(filter: { source: string; status: string; error: string }, limit: number): Promise<WebhookEvent[]>;
  /** Keeps the newest `keep` events of an endpoint and deletes the rest. */
  trimEndpoint(endpointId: string, keep: number): Promise<void>;
  /** Deletes events received before `before` (ISO 8601) whose status is one of `statuses.in` (or none of `statuses.notIn`). */
  deleteReceivedBefore(
    before: string,
    statuses: { in: readonly string[] } | { notIn: readonly string[] },
  ): Promise<void>;
  /** Deletes events of the type whose endpoint is gone (the schema only unlinks them). */
  deleteWithoutEndpoint(eventType: string): Promise<void>;
  /** Deletes an endpoint's events. */
  deleteByEndpoint(endpointId: string): Promise<void>;
};

/** What the GitHub delivery use cases work with. */
export type GitHubDeliveryPorts = {
  ids: { create(): string };
  projects: {
    /** The project the repository is linked to: in that organization only, when one is given. */
    findIdByRepositoryFullName(repositoryFullName: string, workspaceId: string | null): Promise<string | null>;
  };
  clock: Clock;
  webhookEvents: WebhookEventRepository;
  /** The queue events are processed from; none: each is processed at once (`processNow`). */
  queue: { send(message: GitHubQueueMessage): Promise<void> } | null;
  /** Processes the event in this request (no queue): `processGitHubEventUseCase` with the sync ports. */
  processNow(message: GitHubQueueMessage): Promise<void>;
  /** Logs an error that is not the caller's to see (a retry whose processing failed is answered with its status). */
  reportError(error: unknown): void;
};
