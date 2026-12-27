import { type TaskPriority, taskPriorities } from "./task";
import { taskTextLimits } from "./task-input";
import { type Name, parseEnum, parseName } from "./values";

export type WebhookEndpoint = {
  id: string;
  project_id: string;
  name: string;
  secret_hash: string;
  mapping_json: string | null;
  enabled: number;
  created_at: string;
  updated_at: string;
};

export type PublicWebhookEndpoint = WebhookEndpoint & {
  token?: string;
  endpoint_url?: string;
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
