import { ApplicationError } from "./errors";
import { type TaskPriority, taskPriorities } from "./task";
import { taskTextLimits } from "./task-input";
import { type Name, parseEnum, parseName } from "./values";

export type WebhookEndpoint = {
  id: string;
  projectId: string;
  name: string;
  secretHash: string;
  mappingJson: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

/** An endpoint as callers see it: never its secret's hash (every endpoint has one; its token is shown once). */
export type PublicWebhookEndpoint = Omit<WebhookEndpoint, "secretHash"> & {
  token?: string;
  endpointUrl?: string;
};

export type WebhookMapping = {
  source: string;
  defaultPriority: string;
};

export function parseWebhookMapping(mappingJson: string | null): WebhookMapping {
  if (!mappingJson) return { source: "generic_webhook", defaultPriority: "medium" };
  try {
    const parsed = JSON.parse(mappingJson) as Partial<WebhookMapping>;
    return {
      source: stringFrom(parsed.source) ?? "generic_webhook",
      defaultPriority: stringFrom(parsed.defaultPriority) ?? "medium",
    };
  } catch {
    return { source: "generic_webhook", defaultPriority: "medium" };
  }
}

export function stringFrom(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

/**
 * What a generic webhook may make the instance keep (docs/limits.md). The sender holds only an intake token: what it
 * sends is bounded, so a token in the wrong hands cannot fill the database.
 */
export const genericWebhookLimits = {
  /** The longest Idempotency-Key header: longer is 400 value_too_long. */
  idempotencyKey: 200,
  /** Of the JSON body, only this many characters are kept with the event (the task holds the mapped fields). */
  storedPayloadChars: 2_000,
  /** Events kept per endpoint: the oldest go when a new one passes it. */
  eventsPerEndpoint: 1_000,
} as const;

/** How long webhook events (GitHub and generic) are kept, by the hourly cron. */
export const webhookEventRetentionDays = {
  /** Processed or skipped: a repeat within it is recognized. */
  finished: 30,
  /** Failed, or still queued (stale): long enough to look into, then deleted. */
  unfinished: 7,
} as const;

/**
 * Where a webhook event (GitHub or generic) stands: queued → processing (a consumer took it) → processed / skipped /
 * failed (with the error). `received` is the status of events kept before migration 0023.
 */
export const webhookEventStatuses = ["received", "queued", "processing", "processed", "skipped", "failed"] as const;
export type WebhookEventStatus = (typeof webhookEventStatuses)[number];

/** Finished: a repeat of the same delivery does nothing. */
export const finishedWebhookStatuses: readonly string[] = ["processed", "skipped"] satisfies WebhookEventStatus[];

/** Not finished and not being handled: a consumer may take it. */
export const claimableWebhookStatuses: readonly string[] = [
  "queued",
  "failed",
  "received",
] satisfies WebhookEventStatus[];

export function isFinishedWebhookStatus(status: string | null | undefined): boolean {
  return finishedWebhookStatuses.includes(status ?? "");
}

export function isClaimableWebhookStatus(status: string | null | undefined): boolean {
  return claimableWebhookStatuses.includes(status ?? "");
}

/**
 * How long a consumer holds an event it took (`processing`). Past it the event may be taken again, so one whose
 * consumer died is not stuck. Shorter than the queue's retries of a message that found the event taken
 * (30 s, doubling, at most 300 s, 5 times), so the last of them finds it free.
 */
export const webhookEventLeaseMs = 5 * 60 * 1000;

/** The error of an event that could not be put on the queue when it came: the cron sends it again. */
export const queueSendFailed = "queue_send_failed";

/** The longest error kept with a failed event. */
export const webhookEventErrorMaxChars = 1000;

/** The event type of a generic webhook's event. */
export const genericWebhookEventType = "generic.task.create";

/** The times before which events are purged (`webhookEventRetentionDays`): finished ones, and the others. */
export function webhookEventPurgeCutoffs(now: Date): { finishedBefore: Date; unfinishedBefore: Date } {
  const day = 24 * 60 * 60 * 1000;
  return {
    finishedBefore: new Date(now.getTime() - webhookEventRetentionDays.finished * day),
    unfinishedBefore: new Date(now.getTime() - webhookEventRetentionDays.unfinished * day),
  };
}

/**
 * What is kept of a generic webhook's body: the body itself when it is short, else its first characters (marked
 * truncated). The task holds the mapped fields; the event keeps only enough to see what was sent.
 */
export function storedGenericWebhookPayload(endpointId: string, payload: Record<string, unknown>): string {
  const body = JSON.stringify(payload);
  const max = genericWebhookLimits.storedPayloadChars;
  if (body.length <= max) return JSON.stringify({ endpointId, payload });
  return JSON.stringify({ endpointId, truncated: true, length: body.length, preview: body.slice(0, max) });
}

/** The longest endpoint name and source (the source as tasks store it, `taskTextLimits.source`). */
export const webhookEndpointLimits = { name: 120, source: taskTextLimits.source } as const;

/** What a new endpoint is made from. */
export type WebhookEndpointInput = { name: Name; source: Name; defaultPriority: TaskPriority };

/**
 * A new endpoint's name, source and default priority as sent; each may be left out (or blank): "Generic intake",
 * "generic_webhook", medium. Else the name and source are Names of at most 120 and 100 characters (the source is
 * stored with every task it makes, and a longer one would refuse every delivery), and the priority one of the four
 * (`invalid_priority`).
 */
export function parseWebhookEndpointInput(input: {
  name?: unknown;
  source?: unknown;
  defaultPriority?: unknown;
}): WebhookEndpointInput {
  const blank = (value: unknown) =>
    value === undefined || value === null || (typeof value === "string" && !value.trim());
  const name = (field: "name" | "source", fallback: string) =>
    parseName(blank(input[field]) ? fallback : input[field], { field, max: webhookEndpointLimits[field] });
  return {
    name: name("name", "Generic intake"),
    source: name("source", "generic_webhook"),
    defaultPriority: blank(input.defaultPriority)
      ? "medium"
      : parseEnum(input.defaultPriority, taskPriorities, { field: "defaultPriority", code: "invalid_priority" }),
  };
}

/** A webhook event (GitHub or generic) as kept: what it was and how far it got. */
export type WebhookEvent = {
  id: string;
  projectId: string | null;
  source: string;
  /** A generic endpoint's id; for GitHub, the organization of its own webhook URL, or "" (the installation's). */
  scope: string;
  eventType: string;
  payloadJson: string;
  status: string;
  error: string | null;
  taskId: string | null;
  createdAt: string;
  /** While `processing`, when a consumer took it; else when it finished or failed. */
  processedAt: string | null;
};

/** What a project's list of events shows of each (the payload stays out). */
export type WebhookEventSummary = Pick<
  WebhookEvent,
  "id" | "source" | "eventType" | "status" | "error" | "taskId" | "createdAt" | "processedAt"
>;

/**
 * What a project's GitHub activity list shows of each event. Not the payload: the raw delivery holds repository
 * content (code, commit e-mails) that the project's viewers may not see.
 */
export type GitHubEventSummary = Pick<
  WebhookEvent,
  "id" | "projectId" | "source" | "eventType" | "status" | "createdAt" | "processedAt"
>;

/** How many of a project's latest GitHub events its activity list shows. */
export const gitHubEventListLimit = 20;

/** An event to keep: once per `externalId` within its source and scope (none: always a new one). */
export type NewWebhookEvent = {
  id: string;
  source: string;
  scope: string;
  externalId: string | null;
  projectId: string | null;
  endpointId: string | null;
  eventType: string;
  payload: string;
  status: WebhookEventStatus;
  /** When it came (ISO 8601, from the use case's clock). */
  receivedAt: string;
};

/** A new event, received `now` (ISO 8601): queued, to be handled. */
export function receiveWebhookEvent(
  input: Omit<NewWebhookEvent, "status" | "receivedAt">,
  now: string,
): NewWebhookEvent {
  return { ...input, status: "queued", receivedAt: now };
}

/**
 * A change of an event's status, and when it may be made. Without `when`, always; with it, only from one of its
 * statuses, or (`orProcessingTakenBefore`) from `processing` taken before that time (the lease ran out). Fields left
 * out stay as they are. A repository applies it as one conditional write, so two consumers never both make it.
 */
export type WebhookEventTransition = {
  set: {
    status: WebhookEventStatus;
    error?: string | null;
    taskId?: string | null;
    /** When it was taken (`processing`) or finished (ISO 8601). */
    processedAt?: string;
  };
  when?: { statusIn: readonly string[]; orProcessingTakenBefore?: string };
};

/** Queued again (a redelivery, a retry); not one a consumer is handling (it keeps its claim) or one finished. */
export function requeueWebhookEvent(): WebhookEventTransition {
  return { set: { status: "queued", error: null }, when: { statusIn: claimableWebhookStatuses } };
}

/**
 * Taken by one consumer: from a claimable status, or from `processing` whose consumer took it longer ago than the
 * lease (it died). Never once finished.
 */
export function claimWebhookEvent(now: string): WebhookEventTransition {
  return {
    set: { status: "processing", processedAt: now },
    when: {
      statusIn: claimableWebhookStatuses,
      orProcessingTakenBefore: new Date(new Date(now).getTime() - webhookEventLeaseMs).toISOString(),
    },
  };
}

/**
 * Finished: processed (with the task it made, for a generic webhook), or skipped with the reason (no project, an
 * older event). A task left out stays as it is.
 */
export function finishWebhookEvent(
  outcome: { status: "processed" | "skipped"; reason?: string | null; taskId?: string | null },
  now: string,
): WebhookEventTransition {
  return {
    set: {
      status: outcome.status,
      error: outcome.reason ?? null,
      ...(outcome.taskId !== undefined ? { taskId: outcome.taskId } : {}),
      processedAt: now,
    },
  };
}

/** Failed with the error (its first `webhookEventErrorMaxChars` characters): to look into, and retry. */
export function failWebhookEvent(error: unknown, now: string): WebhookEventTransition {
  const message = error instanceof Error ? error.message : String(error);
  return { set: { status: "failed", error: message.slice(0, webhookEventErrorMaxChars), processedAt: now } };
}

/** Could not be put on the queue when it came: failed with `queueSendFailed`, for the cron to send it again. */
export function queueSendFailedWebhookEvent(now: string): WebhookEventTransition {
  return failWebhookEvent(queueSendFailed, now);
}

/** Whether a transition's condition lets it change the event as it stands. */
export function webhookEventTransitionAllowed(
  event: Pick<WebhookEvent, "status" | "processedAt">,
  transition: WebhookEventTransition,
): boolean {
  const when = transition.when;
  if (!when) return true;
  if (when.statusIn.includes(event.status)) return true;
  if (!when.orProcessingTakenBefore || event.status !== "processing" || !event.processedAt) return false;
  return storedTime(event.processedAt) < new Date(when.orProcessingTakenBefore).getTime();
}

/** The event after the transition, or null when its condition refuses it (the event stays as it was). */
export function applyWebhookEventTransition(
  event: WebhookEvent,
  transition: WebhookEventTransition,
): WebhookEvent | null {
  if (!webhookEventTransitionAllowed(event, transition)) return null;
  const { set } = transition;
  return {
    ...event,
    status: set.status,
    ...(set.error !== undefined ? { error: set.error } : {}),
    ...(set.taskId !== undefined ? { taskId: set.taskId } : {}),
    ...(set.processedAt ? { processedAt: storedTimestamp(set.processedAt) } : {}),
  };
}

/** A stored time ("2026-12-01 10:00:00", UTC, or ISO) in milliseconds. */
function storedTime(value: string): number {
  return new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`).getTime();
}

/** A time as stored with an event ("2026-12-01 10:00:00", UTC). */
function storedTimestamp(at: string): string {
  return new Date(at).toISOString().slice(0, 19).replace("T", " ");
}

/**
 * What to do with a delivery kept before under the same id: nothing when it finished (GitHub's "Redeliver" of a
 * processed or skipped one), else queue it again and send it (a manual way to recover a failed or stuck one). A new
 * one is sent.
 */
export function webhookDeliveryAction(received: {
  repeat: boolean;
  event: Pick<WebhookEvent, "status"> | null;
}): "send" | "requeue_and_send" | "ignore" {
  if (!received.repeat) return "send";
  return isFinishedWebhookStatus(received.event?.status) ? "ignore" : "requeue_and_send";
}

/**
 * Whether a project may send an event again: one of its own GitHub events (404 `webhook_event_not_found` otherwise,
 * so another project's events are not revealed), and failed (409 `webhook_event_not_failed`).
 */
export function checkWebhookEventRetry(
  event: Pick<WebhookEvent, "projectId" | "source" | "status"> | null,
  projectId: string,
): void {
  if (!event || event.projectId !== projectId || event.source !== "github") {
    throw new ApplicationError("webhook_event_not_found", 404);
  }
  if (event.status !== "failed") throw new ApplicationError("webhook_event_not_failed", 409);
}

/** Another consumer holds the event: the message is retried later, not recorded as a failure. */
export class WebhookEventBusyError extends Error {
  constructor(eventId: string) {
    super(`webhook event ${eventId} is being processed`);
  }
}

/** How many events a project's list shows: `?limit=` between 1 and 200, else 50. */
export function webhookEventListLimit(value: unknown): number {
  return Math.min(Math.max(Number(value) || 50, 1), 200);
}
