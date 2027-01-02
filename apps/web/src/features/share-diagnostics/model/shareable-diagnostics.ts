/**
 * What of GET /api/system/diagnostics may be copied into a bug report: the fields named here and nothing else, so a
 * field the server adds later is not shared before it is added here too. Versions, states, counts, migration and
 * action names and times only (docs/operations.md, "Sharing diagnostics").
 */
type Shape = true | readonly [Shape] | { readonly [key: string]: Shape };

const shape = {
  generatedAt: true,
  version: true,
  build: true,
  release: true,
  commit: true,
  channel: true,
  authMode: true,
  database: true,
  managed: { configured: true, provisioned: true },
  readiness: { ready: true, checks: { database: true, schema: true, bindings: true, auth: true } },
  bindings: { db: true, files: true, queue: true },
  migration: { latest: true, expected: true },
  work: {
    outbox: { pending: true, retrying: true, oldestPendingAt: true },
    automations: { running: true, stalled: true, failedLastDay: true },
    queue: { retrying: true, dead: true },
    webhooks: { failed: true },
    recurrences: { failedRuns: true },
    auditFailuresLastDay: [{ action: true, count: true }],
    lastUpdate: { tag: true, status: true, requestedAt: true, finishedAt: true },
  },
  telemetry: true,
} as const satisfies Shape;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function pick(value: unknown, allowed: Shape): unknown {
  if (allowed === true) {
    return typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? value : null;
  }
  if (Array.isArray(allowed)) {
    return Array.isArray(value) ? value.map((item) => pick(item, allowed[0])) : null;
  }
  if (!isRecord(value)) return null;
  const fields = allowed as { readonly [key: string]: Shape };
  return Object.fromEntries(
    Object.keys(fields)
      .filter((key) => key in value)
      .map((key) => [key, pick(value[key], fields[key]!)]),
  );
}

/** The diagnostics as the text to copy: the allowed fields, as indented JSON. */
export function shareableDiagnostics(report: unknown): string {
  return JSON.stringify(pick(report, shape), null, 2);
}
