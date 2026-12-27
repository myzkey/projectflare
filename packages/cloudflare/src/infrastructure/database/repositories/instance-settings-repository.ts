/**
 * Stores an instance's limits and read-only state (domain/instance.ts, docs/limits.md): one row. Without the row
 * there are no limits and the instance is active, as before. Also counts what the limits count (UsagePort).
 */
import { ApplicationError } from "@projectflare/core/domain/errors";
import {
  defaultInstanceSettings,
  type InstanceSettings,
  storedLimits,
  storedState,
} from "@projectflare/core/domain/instance";
import type { InstanceSettingsRepository, LimitPorts, UsagePort } from "@projectflare/core/ports/instance";
import type { Env } from "../../cloudflare/env";
import { database, hasDatabase, sqlNow } from "../database";

// Read on every request that writes: kept a few seconds per database, and dropped when this isolate changes it.
const cache = new WeakMap<object, { value: InstanceSettings; at: number }>();
const cacheMs = 5000;
const cacheKey = (env: Env) => (env.SQL ?? env.DB ?? env) as object;

function parseLimits(json: string | null | undefined) {
  try {
    return storedLimits(JSON.parse(json ?? "{}"));
  } catch {
    return {};
  }
}

/** For tests that change the row directly: read it again on the next request. */
export function forgetInstanceSettings(env: Env) {
  cache.delete(cacheKey(env));
}

export async function instanceSettings(env: Env): Promise<InstanceSettings> {
  if (!hasDatabase(env)) return defaultInstanceSettings;
  const cached = cache.get(cacheKey(env));
  if (cached && Date.now() - cached.at < cacheMs) return cached.value;
  const row = await database(env)
    .db.selectFrom("instance_settings")
    .selectAll()
    .where("id", "=", "instance")
    .executeTakeFirst()
    .catch(() => undefined);
  const value: InstanceSettings = row
    ? { limits: parseLimits(row.limits_json), state: storedState(row.state), stateReason: row.state_reason }
    : defaultInstanceSettings;
  cache.set(cacheKey(env), { value, at: Date.now() });
  return value;
}

export function createInstanceSettingsRepository(env: Env): InstanceSettingsRepository {
  return {
    read: () => instanceSettings(env),
    readFresh: () => {
      cache.delete(cacheKey(env));
      return instanceSettings(env);
    },
    save: async (next) => {
      if (!hasDatabase(env)) throw new ApplicationError("database_required", 503);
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
    },
  };
}

/** Refuses a change while the instance is read-only (503, so a caller retries later). */
export async function requireWritable(env: Env) {
  const { state } = await instanceSettings(env);
  if (state === "read_only") throw new ApplicationError("instance_read_only", 503);
}

export function createUsageRepository(env: Env): UsagePort {
  const db = () => database(env).db;
  const number = (row: { n: number | string | bigint } | undefined) => Number(row?.n ?? 0);
  return {
    countProjects: async () => {
      if (!hasDatabase(env)) return 0;
      return number(
        await db()
          .selectFrom("projects")
          .select((eb) => eb.fn.countAll<number>().as("n"))
          .executeTakeFirst(),
      );
    },
    countMembers: async () => {
      if (!hasDatabase(env)) return 0;
      return number(
        await db()
          .selectFrom("workspace_members")
          .select((eb) => eb.fn.count<number>("user_id").distinct().as("n"))
          .executeTakeFirst(),
      );
    },
    storageBytes: async () => {
      if (!hasDatabase(env)) return 0;
      return number(
        await db()
          .selectFrom("attachments")
          .select((eb) => eb.fn.coalesce(eb.fn.sum<number>("byte_size"), eb.lit(0)).as("n"))
          .executeTakeFirst(),
      );
    },
    countOwnedWorkspaces: async (userId) => {
      if (!hasDatabase(env)) return 0;
      return number(
        await db()
          .selectFrom("workspace_members")
          .select((eb) => eb.fn.countAll<number>().as("n"))
          .where("user_id", "=", userId)
          .where("role", "=", "owner")
          .executeTakeFirst(),
      );
    },
  };
}

/** What LimitPolicy reads, for a use case's ports. */
export function createLimitPorts(env: Env): LimitPorts {
  return { settings: createInstanceSettingsRepository(env), usage: createUsageRepository(env) };
}
