/**
 * PoC for issue #223: what the AI Activity receiver would accept from the hook. A stand-in for the contract of #95:
 * every field beyond the allowlist is refused, so a client that sends more is caught rather than stored.
 */
import { RECORDED_EVENTS } from "./sanitize.ts";

const ALLOWED_KEYS = new Set([
  "event",
  "client_session_id",
  "at",
  "sequence",
  "subagent",
  "internal",
  "background",
  "source",
  "reason",
  "tool",
  "notification",
  "error",
  "chars",
  "continued",
  "report",
]);
export const MAX_BODY = 4096;

/** Why a payload is refused, or null when it is accepted. */
export function refusal(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return "not_an_object";
  const record = payload as Record<string, unknown>;
  const extra = Object.keys(record).find((key) => !ALLOWED_KEYS.has(key));
  if (extra) return `unknown_field:${extra}`;
  if (!RECORDED_EVENTS.includes(record.event as never)) return "unknown_event";
  if (typeof record.sequence !== "number" || record.sequence < 1) return "invalid_sequence";
  for (const [key, value] of Object.entries(record))
    if (typeof value === "string" && value.length > 64) return `too_long:${key}`;
  if (record.report !== undefined) {
    const report = record.report as Record<string, unknown>;
    const extraReport = Object.keys(report).find((key) => !["title", "summary", "outcome", "kind"].includes(key));
    if (extraReport) return `unknown_field:report.${extraReport}`;
    if (typeof report.title !== "string" || report.title.length > 120) return "invalid_report_title";
    if (typeof report.summary !== "string" || report.summary.length > 1000) return "invalid_report_summary";
  }
  return null;
}
