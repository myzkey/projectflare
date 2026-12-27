/**
 * The organization's audit log: what an admin reads of it, and which organization an audited change belongs to.
 * Writing an entry is the `AuditLog` port's (each use case or route that records one).
 */
import { listLimit } from "../../domain/values";
import type { AuditLogReader, AuditScopes } from "../../ports/audit";

/** One page of an organization's audit log, newest first: 50 entries unless `limit` asks for 1 to 200. */
export function listAuditLogsUseCase(
  input: { workspaceId: string; source: string | null; before: string | null; limit: unknown },
  ports: { auditLogs: AuditLogReader },
) {
  return ports.auditLogs.list({
    workspaceId: input.workspaceId,
    source: input.source || null,
    before: input.before || null,
    limit: listLimit(input.limit),
  });
}

/**
 * The organization an audited change belongs to: the one the request names, else the project's, else the
 * invitation's. Null when it names none of them, or they are gone. Looked up before the change, since what a change
 * deletes is gone afterwards.
 */
export async function auditedWorkspaceUseCase(
  target: { workspaceId?: string; projectId?: string; invitationId?: string },
  ports: AuditScopes,
): Promise<string | null> {
  if (target.workspaceId) return target.workspaceId;
  if (target.projectId) return ports.workspaceOfProject(target.projectId);
  if (target.invitationId) return ports.workspaceOfInvitation(target.invitationId);
  return null;
}
