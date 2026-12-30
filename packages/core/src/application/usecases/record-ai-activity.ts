import {
  type AiActivity,
  type AiActivityReport,
  type AiSession,
  type AiSessionReport,
  aiActivityConflict,
  isSameAiActivity,
  sessionAfterReport,
} from "../../domain/ai-activity";
import { ApplicationError } from "../../domain/errors";
import type { AiActivityUseCasePorts, AiSessionKey, AiSessionWrite } from "../../ports/ai-activity";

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
