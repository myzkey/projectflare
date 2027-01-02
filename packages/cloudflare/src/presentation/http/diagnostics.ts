/**
 * GET /api/system/diagnostics: what an operator needs to see how an instance is doing, without reading its content
 * (docs/operations.md, "Monitoring"). Counts, states, versions and error codes only: no titles, bodies, emails,
 * tokens, secrets or request bodies. For the installation's admins, and in managed mode for the control plane (its
 * provisioning secret).
 */
import type { Env } from "../../infrastructure/cloudflare/env";
import { isManagedMode } from "../../infrastructure/cloudflare/env";
import { managedStatus } from "../../infrastructure/cloudflare/identity/managed-user";
import { versionReportOverviewUseCase } from "@projectflare/core/application/usecases/manage-version-report";
import { createDiagnosticsRepository, createVersionReportPorts } from "../../infrastructure/adapters";
import { createSchemaStatus } from "../../infrastructure/database/schema-status";
import { readiness } from "./health";

export async function diagnostics(env: Env, now = new Date()) {
  const ready = await readiness(env);
  // Reported, not decided: whether a database is configured (its dialect, null without one).
  const schema = createSchemaStatus(env);
  const base = {
    generatedAt: now.toISOString(),
    version: env.APP_VERSION ?? "dev",
    build: env.BUILD_ID ?? null,
    release: env.RELEASE_TAG ?? null,
    commit: env.SOURCE_COMMIT ?? null,
    channel: env.UPDATE_CHANNEL ?? null,
    authMode: isManagedMode(env) ? "managed" : "access",
    // The kind of database only, never its name or address.
    database: schema.dialect === null ? null : schema.dialect === "postgres" ? "postgresql" : "d1",
    managed: isManagedMode(env) ? await managedStatus(env) : null,
    readiness: ready,
    bindings: { db: schema.dialect !== null, files: Boolean(env.FILES), queue: Boolean(env.PROJECTFLARE_QUEUE) },
    // What really leaves the installation on its own: "version-report" only while an admin's yes stands and a
    // report can be sent (a destination is set, not forced off), "none" otherwise. The choice itself is not here.
    telemetry: await versionReportOverviewUseCase(createVersionReportPorts(env))
      .then((report) => (report.sending ? "version-report" : "none"))
      .catch(() => "none"),
  };
  if (schema.dialect === null || ready.checks.database !== "ok") {
    return { ...base, migration: null, work: null };
  }
  return {
    ...base,
    migration: { latest: await schema.latest().catch(() => null), expected: schema.expected },
    work: await createDiagnosticsRepository(env)
      .workCounts(now)
      .catch(() => null),
  };
}
