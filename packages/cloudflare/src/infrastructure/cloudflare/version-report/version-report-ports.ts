import { readVersionReportDestination, type VersionReportPayload } from "@projectflare/core/domain/version-report";
import type { VersionReportPorts } from "@projectflare/core/ports/version-report";
import { systemClock } from "../../clock";
import { createAuditLog } from "../../database/repositories/audit-log-repository";
import { createVersionReportRepository } from "../../database/repositories/version-report-repository";
import { createSchemaStatus } from "../../database/schema-status";
import { type Env, isManagedMode, isVersionReportForcedOff } from "../env";

/**
 * POSTs the report. The body is the six fields and the only header is its content type: nothing else about the
 * installation goes with it. A redirect is not followed (its 3xx is the answer), so the body only ever goes to the
 * address the installation configured.
 */
async function sendReport(fetcher: typeof fetch, url: string, payload: VersionReportPayload, timeoutMs: number) {
  const response = await fetcher(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    redirect: "manual",
    signal: AbortSignal.timeout(timeoutMs),
  });
  // Only the status counts: whatever the answer's body holds is not read.
  await response.body?.cancel().catch(() => undefined);
  return { status: response.status, retryAfter: response.headers.get("retry-after") };
}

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
    send: (url, payload, timeoutMs) => sendReport(fetch, url, payload, timeoutMs),
    wait: (ms) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve()),
  };
}
