/**
 * The version report of a self-hosted installation: six fields that say which version runs, sent about once a day
 * to the destination the installation configured, and only after one of its admins said yes
 * (docs/operations.md, "Version report"; the body is docs/contracts/instance-ping.v1.schema.json). Off until then:
 * nothing is sent, no id is made, nothing is retried.
 */
import { type Brand, parseBoolean } from "./values";

/** The id the report carries: a random UUID (version 4, lower case), made for this and derived from nothing. */
export type InstanceId = Brand<string, "InstanceId">;

const instanceIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Whether the value is an id the contract accepts. A stored or generated id that is not one is never sent. */
export function isInstanceId(value: unknown): value is InstanceId {
  return typeof value === "string" && instanceIdPattern.test(value);
}

/** The admin's choice as a request sends it: `true` (report) or `false` (do not), and nothing else. */
export function parseVersionReportChoice(value: unknown): boolean {
  return parseBoolean(value, { field: "enabled" });
}

/** The body of the report: exactly these six fields (schema version 1 allows no other). */
export type VersionReportPayload = {
  schemaVersion: 1;
  instanceId: InstanceId;
  version: string;
  build: string;
  database: "d1" | "postgresql";
  releaseChannel: "stable" | "edge";
};

/** What the running Worker says about itself, as its variables hold it (not yet fit for the report). */
export type VersionReportRunning = {
  version: string | null;
  build: string | null;
  database: string | null;
  channel: string | null;
};

type ReportFacts = Omit<VersionReportPayload, "schemaVersion" | "instanceId">;

/** The field of the running Worker that the contract would refuse: with one, nothing is sent. */
export type UnreportableField = "version" | "build" | "database" | "channel";

/**
 * The four facts of the report, from the running Worker. A release reports its tag (`v1.2.3` is sent as `1.2.3`);
 * a build between releases reports the version it was built from (`1.2.3+<build>` is sent as `1.2.3`, the build
 * says which commit). Anything the contract does not allow (no build id, a pre-release, an unknown database or
 * channel) gives the field that stands in the way instead: nothing is guessed or cut to fit.
 */
export function readReportFacts(
  running: VersionReportRunning,
): { ok: true; facts: ReportFacts } | { ok: false; field: UnreportableField } {
  const version = /^v?(\d{1,5}\.\d{1,5}\.\d{1,5})(?:\+[0-9A-Za-z.-]{1,64})?$/.exec(running.version ?? "")?.[1];
  if (!version) return { ok: false, field: "version" };
  const build = running.build ?? "";
  if (!/^[0-9a-f]{12}$/.test(build)) return { ok: false, field: "build" };
  const database = running.database;
  if (database !== "d1" && database !== "postgresql") return { ok: false, field: "database" };
  const releaseChannel = running.channel;
  if (releaseChannel !== "stable" && releaseChannel !== "edge") return { ok: false, field: "channel" };
  return { ok: true, facts: { version, build, database, releaseChannel } };
}

export function versionReportPayload(instanceId: InstanceId, facts: ReportFacts): VersionReportPayload {
  return {
    schemaVersion: 1,
    instanceId,
    version: facts.version,
    build: facts.build,
    database: facts.database,
    releaseChannel: facts.releaseChannel,
  };
}

/**
 * Where the report goes. There is no built-in address: the installation names one (VERSION_REPORT_URL), or nothing
 * can be sent. It must be a plain https address, so that what the screen shows is all of it: no user or password,
 * no query and no fragment.
 */
export type VersionReportDestination = { state: "unset" } | { state: "invalid" } | { state: "ok"; url: string };

export function readVersionReportDestination(value: string | null | undefined): VersionReportDestination {
  const text = value?.trim();
  if (!text) return { state: "unset" };
  if (text.length > 2000 || /[?#\s]/.test(text) || !URL.canParse(text)) return { state: "invalid" };
  const url = new URL(text);
  if (url.protocol !== "https:" || url.username || url.password) return { state: "invalid" };
  return { state: "ok", url: url.href };
}

/**
 * Why no report can be sent whatever the admin chose, most decisive first: the instance is run by a control plane,
 * the installation forced the report off (VERSION_REPORT=off), no destination is set or it is not a plain https
 * address, or the running Worker has a field the contract refuses.
 */
export type VersionReportBlock =
  | "managed"
  | "forced_off"
  | "no_destination"
  | "invalid_destination"
  | UnreportableField;

export type VersionReportSetup = {
  managed: boolean;
  forcedOff: boolean;
  destination: VersionReportDestination;
  running: VersionReportRunning;
};

export function versionReportBlock(setup: VersionReportSetup): VersionReportBlock | null {
  if (setup.managed) return "managed";
  if (setup.forcedOff) return "forced_off";
  if (setup.destination.state === "unset") return "no_destination";
  if (setup.destination.state === "invalid") return "invalid_destination";
  const facts = readReportFacts(setup.running);
  return facts.ok ? null : facts.field;
}

/** How the last attempt ended. */
export type VersionReportResult = "sent" | "rejected" | "redirected" | "rate_limited" | "unavailable" | "unreachable";

const results: readonly string[] = ["sent", "rejected", "redirected", "rate_limited", "unavailable", "unreachable"];

export function storedVersionReportResult(value: string | null): VersionReportResult | null {
  return value !== null && results.includes(value) ? (value as VersionReportResult) : null;
}

/** What is stored about the report. No such record: nobody chose yet, which is off. */
export type VersionReportState = {
  enabled: boolean;
  decidedAt: string;
  /** Null until the first yes. Kept when the report is switched off. */
  instanceId: InstanceId | null;
  /** When the next report is due; null while off. */
  nextSendAt: string | null;
  lastAttemptAt: string | null;
  lastResult: VersionReportResult | null;
  lastSentAt: string | null;
  /** Attempts that failed in a row. */
  failures: number;
};

const hour = 60 * 60 * 1000;

/** A report about once in this long. */
export const versionReportIntervalMs = 24 * hour;
/** After a report, the next one is never due sooner than this, also when the report is switched off and on. */
const minimumGapMs = 21 * hour;

/**
 * When the first report after a yes is due: at a random moment of the next 24 hours, so that installations do not
 * all report at the same time of day. Switching the report off and on again does not bring a report forward: the
 * one before it still counts.
 */
export function firstVersionReportAt(now: Date, random: number, lastSentAt: string | null): string {
  const last = lastSentAt ? Date.parse(lastSentAt) : Number.NaN;
  const earliest = Number.isNaN(last) ? now.getTime() : Math.max(now.getTime(), last + minimumGapMs);
  return new Date(earliest + Math.floor(fraction(random) * versionReportIntervalMs)).toISOString();
}

/** A random number as the port gives it, kept within 0 (included) and 1 (excluded) whatever it gives. */
function fraction(random: number): number {
  return Number.isFinite(random) ? Math.min(Math.max(random, 0), 0.999_999) : 0;
}

/** The next report is due a day after the last, give or take this long, so the time of day drifts. */
const intervalJitterMs = 3 * hour;
/** The receiver's Retry-After is honoured from this (its own minimum) up to a day. */
const minimumRetryMs = 60 * 1000;
/**
 * The cron runs on the hour, and an attempt ends a few minutes after it. A wait "of an hour" is therefore this much
 * shorter, so that it is over at the next run rather than a moment after it.
 */
const cronSlackMs = 10 * 60 * 1000;

/**
 * How long the run that sends a report holds it: nobody else sends meanwhile, and if that run dies the report is
 * due again afterwards. Longer than the run's own wait and timeout, shorter than the cron's hour.
 */
export const versionReportClaimMs = 30 * 60 * 1000;

/**
 * The run that sends waits a random time up to this first: the cron fires on the hour everywhere, and the reports
 * of all installations due that hour should not arrive in its first second.
 */
export const versionReportSpreadMs = 5 * 60 * 1000;

/** How long the receiver gets to answer. */
export const versionReportTimeoutMs = 5000;

/** What the receiver answered; null when it did not (no connection, or no answer in time). */
export type VersionReportAnswer = { status: number; retryAfter: string | null } | null;

/**
 * What an answer means. 2xx (the contract says 204): received. 429: asked to slow down. 5xx: the receiver is not
 * working now. A redirect is never followed, and like any other 4xx (400, 405, 413 by the contract) it says that
 * sending the same again is pointless.
 */
export function versionReportResult(answer: VersionReportAnswer): VersionReportResult {
  if (!answer) return "unreachable";
  if (answer.status >= 200 && answer.status < 300) return "sent";
  if (answer.status >= 300 && answer.status < 400) return "redirected";
  if (answer.status === 429) return "rate_limited";
  if (answer.status >= 500) return "unavailable";
  return "rejected";
}

/** Retry-After as milliseconds from now: seconds, or an HTTP date. Null when absent or not understood. */
function retryAfterMs(value: string | null, now: Date): number | null {
  const text = value?.trim();
  if (!text) return null;
  if (/^\d{1,9}$/.test(text)) return Number(text) * 1000;
  const date = Date.parse(text);
  return Number.isNaN(date) ? null : date - now.getTime();
}

/** 1 hour, then 2, 4, 8, 16 and from there a day, each less the cron's slack. */
function backoffMs(failures: number): number {
  return Math.min(hour * 2 ** Math.min(Math.max(failures, 1) - 1, 10), versionReportIntervalMs) - cronSlackMs;
}

/**
 * When the next report is due after an attempt, and how many attempts have failed in a row by then.
 * - Received: in 24 hours, give or take three.
 * - Refused, or redirected: the same body is not sent again; the next report is the next day's.
 * - Asked to slow down: after the receiver's Retry-After (at least 60 seconds), which with the hourly cron is one
 *   more attempt; if that one is told the same, the waits below apply, so never more than one extra try in an hour.
 * - Not working or not reachable: after 1 hour, then 2, 4, 8, 16, then once a day.
 */
export function nextVersionReport(
  result: VersionReportResult,
  input: { now: Date; random: number; failures: number; retryAfter: string | null },
): { nextSendAt: string; failures: number } {
  const at = (ms: number) => new Date(input.now.getTime() + Math.round(ms)).toISOString();
  if (result === "sent" || result === "rejected" || result === "redirected") {
    const jitter = (fraction(input.random) * 2 - 1) * intervalJitterMs;
    return { nextSendAt: at(versionReportIntervalMs + jitter), failures: 0 };
  }
  const failures = Math.max(0, Math.trunc(input.failures)) + 1;
  if (result === "rate_limited") {
    const asked = Math.min(
      Math.max(retryAfterMs(input.retryAfter, input.now) ?? minimumRetryMs, minimumRetryMs),
      versionReportIntervalMs,
    );
    return { nextSendAt: at(failures === 1 ? asked : Math.max(asked, backoffMs(failures - 1))), failures };
  }
  return { nextSendAt: at(backoffMs(failures)), failures };
}
