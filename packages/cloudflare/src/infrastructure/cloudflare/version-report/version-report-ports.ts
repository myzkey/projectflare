import { readVersionReportDestination } from "@projectflare/core/domain/version-report";
import type { VersionReportPorts } from "@projectflare/core/ports/version-report";
import { systemClock } from "../../clock";
import { createAuditLog } from "../../database/repositories/audit-log-repository";
import { createVersionReportRepository } from "../../database/repositories/version-report-repository";
import { createSchemaStatus } from "../../database/schema-status";
import { type Env, isManagedMode, isVersionReportForcedOff } from "../env";

/**
 * The version report's ports. What it says about the installation comes from the running Worker's own variables,
 * as /api/health shows them; the id comes from the platform's random generator and from nothing else.
 */
export function createVersionReportPorts(env: Env): VersionReportPorts {
  const dialect = createSchemaStatus(env).dialect;
  return {
    reports: createVersionReportRepository(env),
    running: {
      version: env.APP_VERSION ?? null,
      build: env.BUILD_ID ?? null,
      // The kind of database only, never its name or address.
      database: dialect === null ? null : dialect === "postgres" ? "postgresql" : "d1",
      channel: env.UPDATE_CHANNEL ?? null,
    },
    destination: readVersionReportDestination(env.VERSION_REPORT_URL),
    forcedOff: isVersionReportForcedOff(env),
    managed: isManagedMode(env),
    audit: createAuditLog(env),
    clock: systemClock,
    ids: { instanceId: () => crypto.randomUUID(), operationId: () => `vrp_${crypto.randomUUID()}` },
    random: () => Math.random(),
  };
}
