/**
 * An instance's limits and read-only state (docs/limits.md): one row, set by its operator (the control plane in
 * managed mode). Without the row there are no limits and the instance is active, as before.
 */
import { ApplicationError } from "@projectflare/core/domain/errors";
import type { Env } from "../../cloudflare/env";
import { database, hasDatabase, sqlNow } from "../database";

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
export type InstanceState = "active" | "read_only";
export type InstanceSettings = { limits: InstanceLimits; state: InstanceState; stateReason: string | null };

export const limitNames = ["maxProjects", "maxMembers", "maxStorageBytes", "maxAttachmentBytes"] as const;
const defaults: InstanceSettings = { limits: {}, state: "active", stateReason: null };

// Read on every request that writes: kept a few seconds per database, and dropped when this isolate changes it.
const cache = new WeakMap<object, { value: InstanceSettings; at: number }>();
const cacheMs = 5000;
const cacheKey = (env: Env) => (env.SQL ?? env.DB ?? env) as object;

function parseLimits(json: string | null | undefined): InstanceLimits {
  try {
    return checkLimits(JSON.parse(json ?? "{}"));
  } catch {
    return {};
  }
}

/** Only the known limits, each a whole number ≥ 0; null or absent removes it. Anything else is refused. */
export function checkLimits(value: unknown): InstanceLimits {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ApplicationError("invalid_limits", 400);
  const limits: InstanceLimits = {};
  for (const [name, limit] of Object.entries(value)) {
    if (!(limitNames as readonly string[]).includes(name)) throw new ApplicationError("invalid_limits", 400, { name });
    if (limit === null || limit === undefined) continue;
    if (!Number.isSafeInteger(limit) || (limit as number) < 0)
      throw new ApplicationError("invalid_limits", 400, { name });
    limits[name as keyof InstanceLimits] = limit as number;
  }
  return limits;
}

/** For tests that change the row directly: read it again on the next request. */
export function forgetInstanceSettings(env: Env) {
  cache.delete(cacheKey(env));
}

export async function instanceSettings(env: Env): Promise<InstanceSettings> {
  if (!hasDatabase(env)) return defaults;
  const cached = cache.get(cacheKey(env));
  if (cached && Date.now() - cached.at < cacheMs) return cached.value;
  const row = await database(env)
    .db.selectFrom("instance_settings")
    .selectAll()
    .where("id", "=", "instance")
    .executeTakeFirst()
    .catch(() => undefined);
  const value: InstanceSettings = row
    ? {
        limits: parseLimits(row.limits_json),
        state: row.state === "read_only" ? "read_only" : "active",
        stateReason: row.state_reason,
      }
    : defaults;
  cache.set(cacheKey(env), { value, at: Date.now() });
  return value;
}

export async function saveInstanceSettings(
  env: Env,
  patch: { limits?: InstanceLimits; state?: InstanceState; stateReason?: string | null },
): Promise<InstanceSettings> {
  if (!hasDatabase(env)) throw new ApplicationError("database_required", 503);
  cache.delete(cacheKey(env));
  const current = await instanceSettings(env);
  const next: InstanceSettings = {
    limits: patch.limits ?? current.limits,
    state: patch.state ?? current.state,
    stateReason:
      patch.state === "active" ? null : patch.stateReason !== undefined ? patch.stateReason : current.stateReason,
  };
  const values = {
    limits_json: JSON.stringify(next.limits),
    state: next.state,
    state_reason: next.stateReason,
    updated_at: sqlNow(),
  };
  await database(env)
    .db.insertInto("instance_settings")
    .values({ id: "instance", ...values })
    .onConflict((oc) => oc.column("id").doUpdateSet(values))
    .execute();
  cache.delete(cacheKey(env));
  return next;
}

/** Refuses a change while the instance is read-only (503, so a caller retries later). */
export async function requireWritable(env: Env) {
  const { state } = await instanceSettings(env);
  if (state === "read_only") throw new ApplicationError("instance_read_only", 503);
}

const reached = (limit: string, max: number) => new ApplicationError("limit_reached", 409, { limit, max });

async function usage(env: Env, limit: "maxProjects" | "maxMembers" | "maxStorageBytes"): Promise<number> {
  const { db } = database(env);
  if (limit === "maxProjects") {
    const row = await db
      .selectFrom("projects")
      .select((eb) => eb.fn.countAll<number>().as("n"))
      .executeTakeFirst();
    return Number(row?.n ?? 0);
  }
  if (limit === "maxMembers") {
    const row = await db
      .selectFrom("workspace_members")
      .select((eb) => eb.fn.count<number>("user_id").distinct().as("n"))
      .executeTakeFirst();
    return Number(row?.n ?? 0);
  }
  const row = await db
    .selectFrom("attachments")
    .select((eb) => eb.fn.coalesce(eb.fn.sum<number>("byte_size"), eb.lit(0)).as("n"))
    .executeTakeFirst();
  return Number(row?.n ?? 0);
}

/**
 * Writes something a limit counts, within the limit: refused before when the limit is already used up, and checked
 * again after, when concurrent writes could have passed together: then this one is undone and refused, so the
 * count never stays above the limit (at worst, both are refused).
 */
export async function withinLimit(
  env: Env,
  limit: "maxProjects" | "maxMembers" | "maxStorageBytes",
  options: { adds: number; write: () => Promise<void>; undo: () => Promise<void> },
) {
  const max = hasDatabase(env) ? (await instanceSettings(env)).limits[limit] : undefined;
  if (max === undefined) return options.write();
  if (options.adds > 0 && (await usage(env, limit)) + options.adds > max) throw reached(limit, max);
  await options.write();
  if ((await usage(env, limit)) > max) {
    await options.undo();
    throw reached(limit, max);
  }
}

/** The largest single attachment the instance takes: its limit, if lower than the built-in one. */
export async function attachmentByteLimit(env: Env): Promise<number | undefined> {
  return (await instanceSettings(env)).limits.maxAttachmentBytes;
}
