/**
 * An instance's limits and read-only state (docs/limits.md): set by its operator (the control plane in managed
 * mode). Without settings there are no limits and the instance is active.
 */
import { ApplicationError } from "./errors";

export type InstanceLimits = {
  /** Projects in the instance. */
  maxProjects?: number;
  /** People who belong to at least one organization. */
  maxMembers?: number;
  /** All attachments together, in bytes. */
  maxStorageBytes?: number;
  /** One attachment, in bytes (never more than the built-in limit). */
  maxAttachmentBytes?: number;
};
export type InstanceLimitName = keyof InstanceLimits;
/** The limits on something the instance holds, counted before and after a write (LimitPolicy). */
export type CountedInstanceLimit = Exclude<InstanceLimitName, "maxAttachmentBytes">;

export const instanceStates = ["active", "read_only"] as const;
export type InstanceState = (typeof instanceStates)[number];
export type InstanceSettings = { limits: InstanceLimits; state: InstanceState; stateReason: string | null };

export const limitNames = ["maxProjects", "maxMembers", "maxStorageBytes", "maxAttachmentBytes"] as const;
/** What an instance without settings has: no limits, active. */
export const defaultInstanceSettings: InstanceSettings = { limits: {}, state: "active", stateReason: null };
/** The longest reason kept for a state change; a longer one is cut. */
export const maxStateReasonLength = 200;

/** Only the known limits, each a whole number ≥ 0; null or absent removes it. Anything else is refused. */
export function checkLimits(value: unknown): InstanceLimits {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ApplicationError("invalid_limits", 400);
  const limits: InstanceLimits = {};
  for (const [name, limit] of Object.entries(value)) {
    if (!(limitNames as readonly string[]).includes(name)) throw new ApplicationError("invalid_limits", 400, { name });
    if (limit === null || limit === undefined) continue;
    if (!Number.isSafeInteger(limit) || (limit as number) < 0)
      throw new ApplicationError("invalid_limits", 400, { name });
    limits[name as InstanceLimitName] = limit as number;
  }
  return limits;
}

/** Limits as stored: anything that is not a valid set of limits is read as none (never refuses a request). */
export function storedLimits(value: unknown): InstanceLimits {
  try {
    return checkLimits(value);
  } catch {
    return {};
  }
}

/** A state as stored: anything but read-only is active. */
export function storedState(value: unknown): InstanceState {
  return value === "read_only" ? "read_only" : "active";
}

/** A state change as sent: `active` or `read_only` (400 `invalid_state` otherwise), with an optional reason. */
export function instanceStateOf(body: { state?: unknown; reason?: unknown }): {
  state: InstanceState;
  stateReason: string | null;
} {
  if (!(instanceStates as readonly unknown[]).includes(body.state)) throw new ApplicationError("invalid_state", 400);
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, maxStateReasonLength) : "";
  return { state: body.state as InstanceState, stateReason: reason || null };
}

export type InstanceSettingsPatch = { limits?: InstanceLimits; state?: InstanceState; stateReason?: string | null };

/** The settings after a change: what it leaves out is kept, and switching to active clears the reason. */
export function applyInstanceSettings(current: InstanceSettings, patch: InstanceSettingsPatch): InstanceSettings {
  return {
    limits: patch.limits ?? current.limits,
    state: patch.state ?? current.state,
    stateReason:
      patch.state === "active" ? null : patch.stateReason !== undefined ? patch.stateReason : current.stateReason,
  };
}

/** The answer when an instance limit is used up: 409, with the limit and its value. */
export const instanceLimitReached = (limit: InstanceLimitName, max: number) =>
  new ApplicationError("limit_reached", 409, { limit, max });

/**
 * What a read-only instance does with a queue message: work the database still holds is redone after read-only ends
 * (the outbox, due recurrences, the overdue scan, by cron), so its message is acknowledged; the rest waits in the
 * queue, tried again every 5 minutes (docs/limits.md).
 */
export function readOnlyQueueAction(messageType: unknown): { ack: true } | { ack: false; retryDelaySeconds: number } {
  const redoneLater = ["outbox.dispatch", "recurrence.run", "automation.overdue_scan"];
  return typeof messageType === "string" && redoneLater.includes(messageType)
    ? { ack: true }
    : { ack: false, retryDelaySeconds: 300 };
}

/**
 * What a request or command asks of the instance, for its read-only state (docs/limits.md): to read, to change
 * something, or one of the changes a read-only instance still takes. Those are switching the state back (else a
 * read-only instance could not be made active again) and starting a project export (a read, sent as a change only so
 * that it is audited).
 */
export const changesAllowedWhileReadOnly = ["instance.set_state", "project.export"] as const;
export type InstanceOperation = "read" | "write" | (typeof changesAllowedWhileReadOnly)[number];

/** The answer to a change while the instance is read-only: 503, so a caller tries again later. */
export const instanceReadOnly = () => new ApplicationError("instance_read_only", 503);

/** Whether the instance takes the operation now: everything while active; reads and the changes above while read-only. */
export function instanceAllows(settings: Pick<InstanceSettings, "state">, operation: InstanceOperation): boolean {
  if (settings.state !== "read_only" || operation === "read") return true;
  return (changesAllowedWhileReadOnly as readonly string[]).includes(operation);
}

/** Whether anything may be written now (sign-in records, audit entries, background work, write tools). */
export function isWritable(settings: Pick<InstanceSettings, "state">): boolean {
  return instanceAllows(settings, "write");
}

/** Refuses an operation the instance does not take now (503 `instance_read_only`). */
export function assertInstanceAllows(settings: Pick<InstanceSettings, "state">, operation: InstanceOperation) {
  if (!instanceAllows(settings, operation)) throw instanceReadOnly();
}

/** Refuses any change while the instance is read-only (503 `instance_read_only`). */
export function assertWritable(settings: Pick<InstanceSettings, "state">) {
  assertInstanceAllows(settings, "write");
}

/** A backup is consistent only while nothing changes: refused (409 `instance_not_read_only`) unless read-only. */
export function assertBackupConsistent(settings: Pick<InstanceSettings, "state">) {
  if (settings.state !== "read_only") throw new ApplicationError("instance_not_read_only", 409);
}
