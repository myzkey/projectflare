import {
  type AiActivity,
  type AiActivityReport,
  type AiSession,
  type AiSessionReport,
  aiActivityConflict,
  aiActivityLimits,
  isSameAiActivity,
  aiSessionDeleted,
  parseAiReport,
  requireAiActivityRoom,
  requireAiReportWithinRetention,
  sessionAfterReport,
} from "../../domain/ai-activity";
import { ApplicationError } from "../../domain/errors";
import type {
  AiActivityPublishPorts,
  AiActivityUseCasePorts,
  AiSessionKey,
  AiSessionWrite,
} from "../../ports/ai-activity";
import { requireAiActivitySharedUseCase } from "./manage-ai-activity-settings";

/** How many times a report is decided again when another report for the same session wrote in between. */
const attempts = 5;

export type AiReportResult = {
  /** The session as stored after the report. */
  session: AiSession;
  /** Whether the report's state was newer and applied. */
  applied: boolean;
  /** `stored` the first time, `duplicate` when the session had it already; null without an activity. */
  activity: "stored" | "duplicate" | null;
};

/**
 * Records one report: a session's state and, optionally, an activity, together (docs/ai-activity.md). Persistence
 * only: who may report to which project, and whether the project shares AI Activity, is checked by the caller
 * (#94, #95). The person is the authenticated one, passed in, never read from the report.
 */
export async function recordAiActivityReportUseCase(
  input: { projectId: string; actorUserId: string; session: AiSessionReport; activity: AiActivityReport | null },
  ports: AiActivityUseCasePorts,
): Promise<AiReportResult> {
  const key: AiSessionKey = {
    projectId: input.projectId,
    actorUserId: input.actorUserId,
    clientSessionId: input.session.clientSessionId,
  };
  let storedOnce = false;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const now = ports.clock.now();
    const current = await ports.aiActivity.findSession(key);
    const next = sessionAfterReport(current, input.session, {
      id: current?.id ?? ports.ids.create(),
      projectId: input.projectId,
      actorUserId: input.actorUserId,
      now,
    });
    let activity: AiActivity | null = null;
    let duplicate = false;
    if (input.activity) {
      const stored = current ? await ports.aiActivity.findActivity(current.id, input.activity.clientActivityId) : null;
      if (stored && !isSameAiActivity(stored, input.activity)) aiActivityConflict(input.activity.clientActivityId);
      if (stored) duplicate = true;
      else activity = { ...input.activity, id: ports.ids.create(), sessionId: (next ?? current)!.id, createdAt: now };
    }
    const write: AiSessionWrite | null = !next
      ? null
      : current
        ? { kind: "update", session: next, expectedSequence: current.lastStateSequence }
        : { kind: "insert", session: next };
    const activityResult = () => (input.activity ? (duplicate && !storedOnce ? "duplicate" : "stored") : null);
    if (!write && !activity) return { session: current!, applied: false, activity: activityResult() };
    const saved = await ports.aiActivity.saveReport(key, write, activity);
    if (activity && saved.activityStored) storedOnce = true;
    // Another report wrote the session in between: decide again on what it left (the activity, if stored, stays).
    if (write && !saved.sessionWritten) continue;
    if (activity && !saved.activityStored) {
      // Another report stored the same activity id in between: the same content is a duplicate, other content not.
      const stored = await ports.aiActivity.findActivity((next ?? current)!.id, activity.clientActivityId);
      if (!stored || !isSameAiActivity(stored, input.activity!)) aiActivityConflict(activity.clientActivityId);
      duplicate = true;
    }
    return { session: next ?? current!, applied: Boolean(write), activity: activityResult() };
  }
  throw new ApplicationError("ai_session_busy", 409);
}

export type AiPublishResult = {
  sessionId: string;
  state: AiSession["reportedState"];
  sequence: number;
  applied: boolean;
  activity: "stored" | "duplicate" | null;
};

/**
 * A report as a client sends it (docs/ai-activity.md "Reporting"), for a project whose access the caller has
 * checked (`aiActivity.report`, #94): refused unless the project shares AI Activity, then checked whole, then
 * recorded. A report older than AI Activity is kept, or for a session someone deleted, is refused (410). A new
 * activity past the session's room is refused; one sent again is not. It writes no audit entry: a
 * client reports every few minutes, and the reports are what the page shows.
 */
export async function publishAiActivityReportUseCase(
  input: { projectId: string; actorUserId: string; report: unknown },
  ports: AiActivityPublishPorts,
): Promise<AiPublishResult> {
  await requireAiActivitySharedUseCase(input.projectId, ports);
  const now = ports.clock.now();
  const report = parseAiReport(input.report, now);
  // Nothing the cron would remove, and nothing of a session someone deleted, comes back with a late retry (#98).
  requireAiReportWithinRetention(report, now);
  const key: AiSessionKey = {
    projectId: input.projectId,
    actorUserId: input.actorUserId,
    clientSessionId: report.session.clientSessionId,
  };
  if (await ports.aiActivity.isDeleted(key)) aiSessionDeleted();
  if (report.activity) {
    const stored = await ports.aiActivity.countActivities(key);
    if (stored >= aiActivityLimits.activitiesPerSession) {
      const session = await ports.aiActivity.findSession(key);
      const sent = session && (await ports.aiActivity.findActivity(session.id, report.activity.clientActivityId));
      if (!sent) requireAiActivityRoom(stored);
    }
  }
  const result = await recordAiActivityReportUseCase(
    { projectId: input.projectId, actorUserId: input.actorUserId, session: report.session, activity: report.activity },
    ports,
  );
  return {
    sessionId: result.session.id,
    state: result.session.reportedState,
    sequence: result.session.lastStateSequence,
    applied: result.applied,
    activity: result.activity,
  };
}
