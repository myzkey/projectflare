import { latestMigration } from "../../infrastructure/database/repositories/lookups";
import { accessMode, type Env, isDevelopmentMode, isManagedMode } from "../../infrastructure/cloudflare/env";
import { currentAccessMode } from "../../infrastructure/cloudflare/identity/access-user";
import { managedStatus } from "../../infrastructure/cloudflare/identity/managed-user";
import { hasDatabase, usesPostgres } from "../../infrastructure/database/database";
import { expectedMigrations } from "../../infrastructure/database/schema";
import { json } from "./responses";

/**
 * GET /api/health: public, so deploy checks can call it. It tells which build runs and whether its database
 * has every migration, never anything about the data. 503 when the database is configured but unusable.
 */
export async function healthResponse(env: Env): Promise<Response> {
  // A database that is not ready answers below; the variables alone still say how sign-in is set up.
  const managed = isManagedMode(env);
  const access = isDevelopmentMode(env) || managed ? null : await currentAccessMode(env).catch(() => accessMode(env));
  const base = {
    service: "projectflare",
    version: env.APP_VERSION ?? "dev",
    build: env.BUILD_ID ?? null,
    channel: env.UPDATE_CHANNEL ?? null,
    deployedAt: env.CF_VERSION_METADATA?.timestamp ?? null,
    authMode: managed ? "managed" : isDevelopmentMode(env) ? "development" : "access",
    // Managed mode: whether its settings are complete and its owner provisioned (it answers nothing else until then).
    ...(managed ? { managed: await managedStatus(env) } : {}),
    // "unconfigured" until ACCESS_TEAM_DOMAIN and ACCESS_AUD (or ACCESS_TRUST_HEADERS) are set: nobody can sign in
    // yet. "learned" when an earlier version recorded the Access application from the first sign-in.
    access,
    database: hasDatabase(env) ? (env.SQL?.dialect ?? (usesPostgres(env) ? "postgres" : "sqlite")) : null,
    bindings: { db: hasDatabase(env), files: Boolean(env.FILES), queue: Boolean(env.PROJECTFLARE_QUEUE) },
  };
  if (!hasDatabase(env)) return json({ ok: true, ...base, migration: null });
  try {
    return json({ ok: true, ...base, migration: { latest: await latestMigration(env) } });
  } catch {
    return json({ ok: false, ...base, error: "database_not_ready", migration: null }, 503);
  }
}

/** GET /api/health/live: the Worker answers. Nothing is read, so a database outage does not make it fail. */
export function livenessResponse(): Response {
  return json({ ok: true });
}

type Check<T extends string> = "ok" | T;
export type Readiness = {
  ready: boolean;
  checks: {
    database: Check<"missing" | "unreachable">;
    /** behind: migrations not applied yet; ahead: a newer release's migrations (compatible: they only add). */
    schema: Check<"behind" | "ahead" | "unknown">;
    bindings: Check<"missing">;
    auth: Check<"not_configured" | "not_provisioned">;
  };
};

const migrationNumber = (name: string | null) => (name ? Number.parseInt(name, 10) : Number.NaN);

/**
 * Whether this instance can serve its users: its database answers and has this build's migrations, its required
 * bindings are there and sign-in is set up (in managed mode: configured and provisioned). Only states, never ids,
 * names or counts. A managed instance needs its files and queue too; demo data never counts as ready there.
 */
export async function readiness(env: Env): Promise<Readiness> {
  const managed = isManagedMode(env);
  const development = isDevelopmentMode(env);
  const checks: Readiness["checks"] = { database: "ok", schema: "ok", bindings: "ok", auth: "ok" };

  if (!hasDatabase(env)) {
    // Demo data (no database) is a valid local setup, never a deployed or managed one.
    checks.database = development && !managed ? "ok" : "missing";
    checks.schema = development && !managed ? "ok" : "unknown";
  } else {
    const latest = await latestMigration(env).catch(() => undefined);
    if (latest === undefined) {
      checks.database = "unreachable";
      checks.schema = "unknown";
    } else {
      const dialect = env.SQL?.dialect === "postgres" || usesPostgres(env) ? "postgres" : "sqlite";
      const have = migrationNumber(latest);
      const want = migrationNumber(expectedMigrations[dialect]);
      checks.schema = Number.isNaN(have) || have < want ? "behind" : have > want ? "ahead" : "ok";
    }
  }
  if (managed && (!env.FILES || !env.PROJECTFLARE_QUEUE)) checks.bindings = "missing";

  if (managed) {
    const status = await managedStatus(env);
    checks.auth = !status.configured ? "not_configured" : status.provisioned ? "ok" : "not_provisioned";
  } else if (!development) {
    const mode = await currentAccessMode(env).catch(() => accessMode(env));
    checks.auth = mode === "unconfigured" ? "not_configured" : "ok";
  }
  // A newer schema is fine: migrations only add, so this build still runs on it (docs/updates.md).
  const ready = Object.entries(checks).every(
    ([name, state]) => state === "ok" || (name === "schema" && state === "ahead"),
  );
  return { ready, checks };
}

/** GET /api/health/ready: 200 when ready, 503 otherwise, with the states of readiness(). */
export async function readinessResponse(env: Env): Promise<Response> {
  const report = await readiness(env);
  return json(report, report.ready ? 200 : 503);
}
