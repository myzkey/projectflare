import type { VersionReportOverview } from "@/shared/api";

/**
 * The report as the text that is shown: the body field for field, as it is sent. Before the first yes there is no
 * id yet, so `idPlaceholder` stands where it will be.
 */
export function reportText(payload: NonNullable<VersionReportOverview["payload"]>, idPlaceholder: string): string {
  return JSON.stringify({ ...payload, instanceId: payload.instanceId ?? `(${idPlaceholder})` }, null, 2);
}
