import { hasProjectRole } from "../../domain/access";
import { aiActivityCutoff, aiActivityRetention, requireAiSessionDeletable } from "../../domain/ai-activity";
import { ApplicationError } from "../../domain/errors";
import type { AiActivityUseCasePorts } from "../../ports/ai-activity";
import type { Actor } from "./access-policy";

type Ports = Pick<AiActivityUseCasePorts, "clock" | "aiActivity">;

/**
 * Deletes one session of a project with its activities (#98): the caller's own, or any for the project's admins.
 * The caller has checked that the actor is a member who may change things there (`aiActivity.delete`, never a
 * recording token). 404 unless the session is the project's. Its key is kept, so a client's retry is refused.
 */
export async function deleteAiSessionUseCase(
  input: { projectId: string; sessionId: string; actor: Actor<"user" | "projectRole"> },
  ports: Ports,
): Promise<{ deleted: number }> {
  const session = await ports.aiActivity.getSession(input.sessionId);
  if (!session || session.projectId !== input.projectId) throw new ApplicationError("ai_session_not_found", 404);
  const admin = hasProjectRole(await input.actor.projectRole(input.projectId), "admin");
  requireAiSessionDeletable(session, input.actor.user.id, admin);
  const deleted = await ports.aiActivity.deleteSessions(
    { projectId: input.projectId, sessionId: session.id },
    ports.clock.now(),
  );
  return { deleted };
}

/** Deletes all of the caller's own sessions in a project with their activities (`aiActivity.delete`). */
export async function deleteMyAiSessionsUseCase(
  input: { projectId: string; actorUserId: string },
  ports: Ports,
): Promise<{ deleted: number }> {
  const deleted = await ports.aiActivity.deleteSessions(
    { projectId: input.projectId, actorUserId: input.actorUserId },
    ports.clock.now(),
  );
  return { deleted };
}

/** Deletes every session of a project with their activities; the caller has checked it is an admin there. */
export async function deleteAllAiSessionsUseCase(
  input: { projectId: string },
  ports: Ports,
): Promise<{ deleted: number }> {
  const deleted = await ports.aiActivity.deleteSessions({ projectId: input.projectId }, ports.clock.now());
  return { deleted };
}

/**
 * The cron's share of retention: sessions past keeping go with their activities, and kept keys of deleted sessions
 * past it too, a batch of each per run (docs/ai-activity.md "Retention and deletion").
 */
export async function purgeAiActivityUseCase(ports: Ports): Promise<{ sessions: number; deletions: number }> {
  return ports.aiActivity.purgeBefore(aiActivityCutoff(ports.clock.now()), aiActivityRetention.purgeBatch);
}
