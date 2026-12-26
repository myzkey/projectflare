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
