import type { UsageReport } from "./usage-analysis.ts";

export type UsageBaseline = { reason: string; keys: string[] };
export function assessUsage(report: UsageReport, baseline: UsageBaseline) {
  if (
    !baseline.reason?.trim() ||
    !Array.isArray(baseline.keys) ||
    baseline.keys.some((key) => typeof key !== "string") ||
    new Set(baseline.keys).size !== baseline.keys.length
  )
    throw new Error("Usage baseline requires a reason and unique namespace.key entries.");
  const unreferenced = report.keys
    .filter((key) => key.status === "unreferenced")
    .map((key) => `${key.namespace}.${key.key}`);
  const known = new Set(baseline.keys);
  const newUnreferenced = unreferenced.filter((key) => !known.has(key));
  const obsoleteBaseline = baseline.keys.filter((key) => !unreferenced.includes(key));
  return {
    knownUnreferenced: unreferenced.filter((key) => known.has(key)),
    newUnreferenced,
    obsoleteBaseline,
    strictFailure:
      report.diagnostics.length > 0 || report.unknown > 0 || newUnreferenced.length > 0 || obsoleteBaseline.length > 0,
  };
}
