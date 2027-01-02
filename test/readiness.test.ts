import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { expectedMigrations } from "../packages/cloudflare/src/infrastructure/database/schema";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const secret = "control-plane-secret";
const managedEnv = {
  AUTH_MODE: "managed",
  MANAGED_INSTANCE_ID: "inst_a",
  OIDC_ISSUER: "https://idp.example.com/",
  OIDC_AUDIENCE: "projectflare",
  OIDC_JWKS_URL: "https://idp.example.com/jwks.json",
  PROVISIONING_SECRET: secret,
};

describe.each(testDialects)("readiness and diagnostics on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;
  const call = (path: string, headers: Record<string, string> = {}, target = env) =>
    worker.fetch(new Request(`http://pf.test${path}`, { headers }), target);
  const ready = async (target = env) => {
    const response = await call("/api/health/ready", {}, target);
    return {
      status: response.status,
      body: (await response.json()) as { ready: boolean; checks: Record<string, string> },
    };
  };
  /**
   * Records migrations as applied the way each database's migrator does (PGlite's test schema has no table; a real
   * server's test database was migrated by the migrator, so it has every row already).
   */
  const recordMigration = async (name: string) => {
    if (dialect === "postgres") {
      await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
      await db.exec(
        `INSERT INTO schema_migrations (name, applied_at) VALUES ('${name}', 'now') ON CONFLICT DO NOTHING`,
      );
    } else {
      await db.exec(`INSERT INTO d1_migrations (name, applied_at) VALUES ('${name}', CURRENT_TIMESTAMP)`);
    }
  };

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if (dialect === "postgres") await recordMigration(expectedMigrations.postgres);
  });

  it("answers liveness without reading anything, and readiness with states only", async () => {
    const live = await call("/api/health/live");
    expect(live.status).toBe(200);
    await expect(live.json()).resolves.toEqual({ ok: true });
    expect(live.headers.get("x-request-id")).toBeTruthy();
    expect(await ready()).toEqual({
      status: 200,
      body: { ready: true, checks: { database: "ok", schema: "ok", bindings: "ok", auth: "ok" } },
    });
    // The existing health check is unchanged.
    await expect((await call("/api/health")).json()).resolves.toMatchObject({ ok: true, authMode: "access" });
  });

  it("is not ready behind on migrations, but is with a newer release's (additive) ones", async () => {
    await recordMigration("9998_future.sql");
    expect((await ready()).body).toMatchObject({ ready: true, checks: { schema: "ahead" } });

    const fresh = await createTestDatabase(dialect);
    if (dialect === "postgres") {
      await fresh.exec(
        "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)",
      );
      await fresh.exec("DELETE FROM schema_migrations");
      await fresh.exec("INSERT INTO schema_migrations (name, applied_at) VALUES ('0001_initial.sql', 'now')");
    } else {
      await fresh.exec(`DELETE FROM d1_migrations WHERE name = '${expectedMigrations.sqlite}'`);
    }
    expect(await ready(fresh.env)).toMatchObject({ status: 503, body: { ready: false, checks: { schema: "behind" } } });
  });

  it("is not ready while nobody can sign in, and a managed instance not until configured, provisioned and bound", async () => {
    expect((await ready({ ...env, ACCESS_TRUST_HEADERS: undefined } as Env)).body.checks.auth).toBe("not_configured");

    const managed = { ...env, ...managedEnv, OIDC_AUDIENCE: undefined } as Env;
    expect((await ready(managed)).body).toEqual({
      ready: false,
      checks: { database: "ok", schema: "ok", bindings: "missing", auth: "not_configured" },
    });
    const configured = { ...env, ...managedEnv, FILES: {}, PROJECTFLARE_QUEUE: {} } as unknown as Env;
    expect((await ready(configured)).body.checks.auth).toBe("not_provisioned");
    await db.exec(
      "INSERT INTO system_provisioning (id, instance_id, owner_issuer, owner_subject, owner_user_id) VALUES ('initial', 'inst_a', 'https://idp.example.com/', 'sub', 'usr_x')",
    );
    expect(await ready(configured)).toMatchObject({ status: 200, body: { ready: true } });
    // Without a database an instance is never "ready", in development mode neither.
    const { DB: _db, SQL: _sql, ...withoutDatabase } = configured;
    expect((await ready(withoutDatabase as Env)).body.checks.database).toBe("missing");
    const local = { AUTH_MODE: "development" } as Env;
    expect(await ready(local)).toMatchObject({
      status: 503,
      body: { ready: false, checks: { database: "missing", schema: "unknown" } },
    });
  });

  it("shows diagnostics to the installation's admins and the control plane only, without content", async () => {
    // The first person to sign in owns the installation.
    expect((await call("/api/me", { "CF-Access-Authenticated-User-Email": "admin@example.com" })).status).toBe(200);
    await db.exec(
      "INSERT INTO users (id, email, name) VALUES ('usr_member', 'member@example.com', 'Member'); INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_member', 'member');",
    );
    expect((await call("/api/system/diagnostics")).status).toBe(401);
    const member = await call("/api/system/diagnostics", {
      "CF-Access-Authenticated-User-Email": "member@example.com",
    });
    expect([403, 404]).toContain(member.status);

    await db.exec(
      "INSERT INTO outbox_messages (id, type, payload_json, created_at, available_at, attempts) VALUES ('o1', 'task.changed', '{\"title\":\"Secret plan\"}', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', 2)",
    );
    const admin = await call("/api/system/diagnostics", { "CF-Access-Authenticated-User-Email": "admin@example.com" });
    expect(admin.status).toBe(200);
    const report = (await admin.json()) as Record<string, any>;
    expect(report).toMatchObject({
      authMode: "access",
      database: dialect === "postgres" ? "postgresql" : "d1",
      telemetry: "none",
      readiness: { ready: true },
      migration: { expected: expectedMigrations[dialect === "postgres" ? "postgres" : "sqlite"] },
      work: { outbox: { pending: 1, retrying: 1, oldestPendingAt: "2026-01-01T00:00:00.000Z" }, queue: { dead: 0 } },
    });
    const text = JSON.stringify(report);
    expect(text).not.toContain("Secret plan");
    expect(text).not.toContain("@example.com");

    const managed = { ...env, ...managedEnv } as Env;
    const byControlPlane = await call("/api/system/diagnostics", { authorization: `Bearer ${secret}` }, managed);
    expect(byControlPlane.status).toBe(200);
    await expect(byControlPlane.json()).resolves.toMatchObject({
      authMode: "managed",
      managed: { configured: true, provisioned: false },
      readiness: { ready: false },
    });
    const wrong = await call("/api/system/diagnostics", { authorization: "Bearer guess" }, managed);
    expect(wrong.status).toBe(503);
  });
});
