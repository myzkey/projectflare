import { ApplicationError } from "./errors";
import { invalid, parseEnum, parseInteger, parseName, parseText } from "./values";

/**
 * AI Activity (#91): what people do with AI tools in a project, reported by their own client and kept apart from
 * tasks, task history, notifications and the audit log. A session is one run of a tool (a Claude Code session), an
 * activity a summary of a stretch of its work. Both are self-reported: the server keeps what the client sends, it does
 * not vouch for it. No prompt, conversation, command, file, diff or path is kept: only the fields below.
 *
 * Rules (docs/ai-activity.md):
 * - A session is known by its project, the person who runs it and the client's own id for it. The person comes from
 *   authentication, never from the report.
 * - Its state changes only with a report whose sequence is higher than the last applied one. A stale or repeated
 *   report changes nothing, not even when the session was last seen.
 * - `ended` holds against every older report. A newer one reopens the session: Claude Code resumes a session under
 *   the same id after it ended (docs/ai-activity-claude-code-poc.md).
 * - An activity is known by its session and the client's id for it. Sending it again stores nothing more; sending the
 *   same id with other content is a conflict. It may arrive late, after the session ended or with a stale state.
 */

export const aiSessionStates = ["active", "idle", "ended"] as const;
export type AiSessionState = (typeof aiSessionStates)[number];

export const aiActivityKinds = [
  "implementation",
  "investigation",
  "review",
  "testing",
  "documentation",
  "other",
] as const;
export type AiActivityKind = (typeof aiActivityKinds)[number];

export const aiActivityLimits = {
  /** A client's id for a session or an activity: opaque, chosen by the client, stored as sent. */
  clientIdLength: 128,
  /** A tool's name: claude_code, codex, gemini_cli, other… (lowercase letters, digits and `_`). */
  toolLength: 32,
  sessionTitleLength: 120,
  activityTitleLength: 120,
  summaryLength: 2000,
  outcomeLength: 1000,
  /** A client counter, not a time: it fits a 32-bit column on both databases. */
  maxSequence: 2_147_483_647,
  /** How far a client's clock may run ahead of the server's. */
  clockSkewMs: 5 * 60_000,
  /** The longest stretch one activity may cover. */
  maxActivityMs: 24 * 60 * 60_000,
  /** One report as JSON (UTF-8): the longest fields fit with room to spare (413 past it). */
  reportBytes: 16_384,
  /** Activities one session keeps (409 `ai_activity_limit_reached` past it): a day of work is a few dozen. */
  activitiesPerSession: 1_000,
} as const;

/** The version of the report a client sends (docs/ai-activity.md "Reporting"); another is refused. */
export const aiReportSchemaVersion = 1;

export type AiSession = {
  id: string;
  projectId: string;
  actorUserId: string;
  clientSessionId: string;
  tool: string;
  title: string | null;
  /** When the client says the session started (whole seconds, ISO 8601 UTC). */
  startedAt: string;
  /** When the server applied the last newer report. */
  lastSeenAt: string;
  reportedState: AiSessionState;
  lastStateSequence: number;
  /** When the server applied the report that ended it; null while it is not ended. */
  endedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AiActivity = {
  id: string;
  sessionId: string;
  clientActivityId: string;
  startedAt: string;
  endedAt: string;
  title: string;
  summary: string;
  outcome: string | null;
  kind: AiActivityKind;
  createdAt: string;
};

/** A session as a report states it, checked. */
export type AiSessionReport = {
  clientSessionId: string;
  tool: string;
  title: string | null;
  state: AiSessionState;
  sequence: number;
  startedAt: string;
};

/** An activity as a report states it, checked. */
export type AiActivityReport = Pick<
  AiActivity,
  "clientActivityId" | "startedAt" | "endedAt" | "title" | "summary" | "outcome" | "kind"
>;

const clientIdShape = new RegExp(`^[A-Za-z0-9._:-]{1,${aiActivityLimits.clientIdLength}}$`);
const toolShape = new RegExp(`^[a-z][a-z0-9_]{0,${aiActivityLimits.toolLength - 1}}$`);
// An instant with its zone: 2026-12-30T04:00:00Z, 2026-12-30T13:00:00.5+09:00.
const instantShape = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/** A client's id for a session or activity: 1 to 128 of A–Z, a–z, 0–9, `.`, `_`, `:` and `-`. */
export function parseAiClientId(value: unknown, field: string): string {
  if (typeof value !== "string" || !clientIdShape.test(value)) invalid("invalid_ai_client_id", field);
  return value;
}

/** A tool's name: a lowercase letter, then up to 31 lowercase letters, digits or `_` (claude_code, codex). */
export function parseAiTool(value: unknown, field = "tool"): string {
  if (typeof value !== "string" || !toolShape.test(value)) invalid("invalid_ai_tool", field);
  return value;
}

/**
 * An instant a client reports, with its zone, cut to whole seconds (the databases keep seconds) and no later than
 * the server's clock allows for skew. ISO 8601 UTC back.
 */
export function parseAiInstant(value: unknown, field: string, now: string): string {
  if (typeof value !== "string" || !instantShape.test(value)) invalid("invalid_ai_time", field);
  const at = Date.parse(value);
  if (!Number.isFinite(at)) invalid("invalid_ai_time", field);
  if (at > Date.parse(now) + aiActivityLimits.clockSkewMs) invalid("ai_time_in_future", field);
  return new Date(Math.floor(at / 1000) * 1000).toISOString();
}

/** A report's session part. `now` is the server's clock. */
export function parseAiSessionReport(input: Record<string, unknown>, now: string): AiSessionReport {
  return {
    clientSessionId: parseAiClientId(input.clientSessionId, "clientSessionId"),
    tool: parseAiTool(input.tool),
    title:
      input.title === undefined || input.title === null
        ? null
        : parseName(input.title, { field: "title", max: aiActivityLimits.sessionTitleLength }),
    state: parseEnum(input.state, aiSessionStates, { field: "state", code: "invalid_ai_state" }),
    sequence: parseInteger(input.sequence, {
      field: "sequence",
      min: 1,
      max: aiActivityLimits.maxSequence,
      code: "invalid_ai_sequence",
    }),
    startedAt: parseAiInstant(input.startedAt, "startedAt", now),
  };
}

/** A report's activity part: a stretch of work no longer than a day, with a title and a summary. */
export function parseAiActivityReport(input: Record<string, unknown>, now: string): AiActivityReport {
  const startedAt = parseAiInstant(input.startedAt, "activity.startedAt", now);
  const endedAt = parseAiInstant(input.endedAt, "activity.endedAt", now);
  const span = Date.parse(endedAt) - Date.parse(startedAt);
  if (span < 0 || span > aiActivityLimits.maxActivityMs) invalid("invalid_ai_activity_period", "activity.endedAt");
  const outcome =
    input.outcome === undefined || input.outcome === null
      ? null
      : parseText(input.outcome, { field: "activity.outcome", max: aiActivityLimits.outcomeLength }).trim() || null;
  const summary = parseText(input.summary, { field: "activity.summary", max: aiActivityLimits.summaryLength }).trim();
  if (!summary) invalid("value_required", "activity.summary");
  return {
    clientActivityId: parseAiClientId(input.clientActivityId, "activity.clientActivityId"),
    startedAt,
    endedAt,
    title: parseName(input.title, { field: "activity.title", max: aiActivityLimits.activityTitleLength }),
    summary,
    outcome,
    kind: parseEnum(input.kind, aiActivityKinds, { field: "activity.kind", code: "invalid_ai_activity_kind" }),
  };
}

/** A whole report, checked: the version, nothing unknown at any level, its size, then each part. */
export type AiReport = { projectId: string; session: AiSessionReport; activity: AiActivityReport | null };

const reportFields = ["schemaVersion", "projectId", "session", "activity"];
const sessionFields = ["clientSessionId", "tool", "title", "state", "sequence", "startedAt"];
const activityFields = ["clientActivityId", "startedAt", "endedAt", "title", "summary", "outcome", "kind"];

function knownObject(value: unknown, field: string, fields: string[], prefix = ""): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("invalid_field", field);
  const unknown = Object.keys(value).find((key) => !fields.includes(key));
  if (unknown !== undefined) invalid("unknown_field", `${prefix}${unknown}`);
  return value as Record<string, unknown>;
}

/** A report as a client sends it, `now` the server's clock. */
export function parseAiReport(input: unknown, now: string): AiReport {
  if (new TextEncoder().encode(JSON.stringify(input ?? null)).length > aiActivityLimits.reportBytes) {
    throw new ApplicationError("ai_activity_report_too_large", 413, { max: aiActivityLimits.reportBytes });
  }
  const report = knownObject(input, "report", reportFields);
  if (report.schemaVersion !== aiReportSchemaVersion) invalid("unsupported_ai_schema_version", "schemaVersion");
  if (typeof report.projectId !== "string" || !report.projectId) invalid("invalid_field", "projectId");
  const session = parseAiSessionReport(knownObject(report.session, "session", sessionFields, "session."), now);
  const activity =
    report.activity === undefined || report.activity === null
      ? null
      : parseAiActivityReport(knownObject(report.activity, "activity", activityFields, "activity."), now);
  return { projectId: report.projectId, session, activity };
}

/** Which of a project's sessions to list: by person, state, tool and when they started ([from, to)). */
export type AiSessionFilter = {
  actorUserId?: string;
  state?: AiSessionState;
  tool?: string;
  startedFrom?: string;
  startedBefore?: string;
};

function filterInstant(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || !instantShape.test(value) || !Number.isFinite(Date.parse(value))) {
    invalid("invalid_ai_time", field);
  }
  return new Date(Date.parse(value)).toISOString();
}

/** A session list's query (`?userId=&state=&tool=&from=&to=`); a blank value filters nothing. */
export function parseAiSessionFilter(query: Record<string, unknown>): AiSessionFilter {
  const given = (key: string) =>
    query[key] === undefined || query[key] === null || query[key] === "" ? undefined : query[key];
  const userId = given("userId");
  const state = given("state");
  const tool = given("tool");
  const from = filterInstant(query.from, "from");
  const to = filterInstant(query.to, "to");
  return {
    ...(userId === undefined ? {} : { actorUserId: String(userId) }),
    ...(state === undefined
      ? {}
      : { state: parseEnum(state, aiSessionStates, { field: "state", code: "invalid_ai_state" }) }),
    ...(tool === undefined ? {} : { tool: parseAiTool(tool) }),
    ...(from === undefined ? {} : { startedFrom: from }),
    ...(to === undefined ? {} : { startedBefore: to }),
  };
}

/** 409 once a session keeps as many activities as it may. */
export function requireAiActivityRoom(stored: number): void {
  if (stored >= aiActivityLimits.activitiesPerSession) {
    throw new ApplicationError("ai_activity_limit_reached", 409, { max: aiActivityLimits.activitiesPerSession });
  }
}

/**
 * The session after a report, or null when the report is not newer than the last applied one and changes nothing.
 * A new session takes the report as it is. A known one keeps its tool and start; its title changes only when the
 * report gives one; an `ended` report records the end, a newer report in another state reopens it.
 */
export function sessionAfterReport(
  current: AiSession | null,
  report: AiSessionReport,
  context: { id: string; projectId: string; actorUserId: string; now: string },
): AiSession | null {
  if (current && report.sequence <= current.lastStateSequence) return null;
  const endedAt = report.state === "ended" ? context.now : null;
  if (!current) {
    return {
      id: context.id,
      projectId: context.projectId,
      actorUserId: context.actorUserId,
      clientSessionId: report.clientSessionId,
      tool: report.tool,
      title: report.title,
      startedAt: report.startedAt,
      lastSeenAt: context.now,
      reportedState: report.state,
      lastStateSequence: report.sequence,
      endedAt,
      createdAt: context.now,
      updatedAt: context.now,
    };
  }
  return {
    ...current,
    title: report.title ?? current.title,
    lastSeenAt: context.now,
    reportedState: report.state,
    lastStateSequence: report.sequence,
    endedAt,
    updatedAt: context.now,
  };
}

/** Whether a stored activity is the one a report sends again (the same content), so storing it again is a no-op. */
export function isSameAiActivity(stored: AiActivity, report: AiActivityReport): boolean {
  return (
    stored.startedAt === report.startedAt &&
    stored.endedAt === report.endedAt &&
    stored.title === report.title &&
    stored.summary === report.summary &&
    stored.outcome === report.outcome &&
    stored.kind === report.kind
  );
}

/**
 * Whether a project shares AI Activity: off until a project admin turns it on (#94). Turning it off refuses new
 * reports and keeps what was shared; deleting it is another, explicit operation (#98): one's own sessions, or a project
 * admin's deletion of any.
 */
export type AiActivitySettings = {
  projectId: string;
  enabled: boolean;
  updatedByUserId: string | null;
  updatedAt: string | null;
};

/** A project that never set it: not shared. */
export const unsetAiActivitySettings = (projectId: string): AiActivitySettings => ({
  projectId,
  enabled: false,
  updatedByUserId: null,
  updatedAt: null,
});

/** 403 unless the project shares AI Activity. */
export function requireAiActivityShared(settings: AiActivitySettings): void {
  if (!settings.enabled) throw new ApplicationError("ai_activity_not_shared", 403);
}

/** 409: the client sent an activity id it used before, with other content. */
export function aiActivityConflict(clientActivityId: string): never {
  throw new ApplicationError("ai_activity_conflict", 409, { clientActivityId });
}

/**
 * How long AI Activity is kept, and how it goes (#98, docs/ai-activity.md "Retention and deletion"):
 * - A session not heard from for `days` goes with its activities, a batch at a time on the hourly cron: no exact
 *   time of deletion is promised.
 * - Nothing older than that is accepted either, so a late retry cannot bring back what the cron removed.
 * - A session someone deleted leaves its key (project, person, client id) and nothing else, refused from then on; the
 *   key goes after `days` too, by when its reports would be refused as too old anyway.
 */
export const aiActivityRetention = {
  days: 90,
  /** Sessions, and kept keys, one cron run removes at most. */
  purgeBatch: 200,
} as const;

/** Before this instant, a session's last report is past keeping. */
export function aiActivityCutoff(now: string): string {
  return new Date(Date.parse(now) - aiActivityRetention.days * 86_400_000).toISOString();
}

/** 410 for a report about something older than AI Activity is kept: its session's start or its activity's end. */
export function requireAiReportWithinRetention(report: AiReport, now: string): void {
  const cutoff = Date.parse(aiActivityCutoff(now));
  if (Date.parse(report.session.startedAt) < cutoff) {
    throw new ApplicationError("ai_activity_report_expired", 410, { field: "session.startedAt" });
  }
  if (report.activity && Date.parse(report.activity.endedAt) < cutoff) {
    throw new ApplicationError("ai_activity_report_expired", 410, { field: "activity.endedAt" });
  }
}

/** 410: the report is for a session someone deleted. A client drops it. */
export function aiSessionDeleted(): never {
  throw new ApplicationError("ai_session_deleted", 410);
}

/** 403 unless the session is the caller's own or the caller administers its project. */
export function requireAiSessionDeletable(session: AiSession, actorUserId: string, projectAdmin: boolean): void {
  if (session.actorUserId !== actorUserId && !projectAdmin) throw new ApplicationError("ai_session_not_yours", 403);
}

/**
 * Links between activities and tasks (#99): made and removed by hand, never by the server. An activity needs none and
 * may have many; a task may have many. A link joins an activity and a task of the same project, and is all it does:
 * it changes nothing of the task (its status, its time) and nothing of the activity. It goes with either.
 */
export type AiActivityTaskLink = {
  activityId: string;
  taskId: string;
  linkedByUserId: string | null;
  createdAt: string;
};

/** A task as a link shows it. */
export type AiLinkedTask = { id: string; projectId: string; number: number | null; title: string };

/**
 * 404 unless the activity and the task are both the project's: a task elsewhere is out of sight here, whoever may see
 * it in its own project.
 */
export function requireLinkableInProject(
  projectId: string,
  activityProjectId: string | null,
  task: Pick<AiLinkedTask, "projectId"> | null,
): void {
  if (activityProjectId !== projectId) throw new ApplicationError("ai_activity_not_found", 404);
  if (!task || task.projectId !== projectId) throw new ApplicationError("task_not_found", 404);
}
