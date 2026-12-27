/**
 * An invitation's rows and core's Invitation, both ways, for D1 and PostgreSQL alike (the same columns): the one
 * place that knows `workspace_invitations`' columns. The token's hash is a column but never part of the entity.
 */
import type { InvitableWorkspaceRole, ProjectRole } from "@projectflare/core/domain/access";
import { type Email, storedValue } from "@projectflare/core/domain/values";
import type { Invitation } from "@projectflare/core/ports/members";
import type { Insertable } from "kysely";
import type { Database } from "../database";

/** An invitation as a read gives it: its columns, with its organization's, project's and inviter's names joined. */
export type InvitationRow = {
  id: string;
  workspace_id: string;
  workspace_name?: string | null;
  email: string;
  role: string;
  project_id: string | null;
  project_name?: string | null;
  project_role: string | null;
  invited_by_user_id: string | null;
  invited_by_name?: string | null;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

export function invitationFromRow(row: InvitationRow): Invitation {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    ...(row.workspace_name === undefined || row.workspace_name === null ? {} : { workspaceName: row.workspace_name }),
    // Normalized when it was written: read back as it is.
    email: storedValue<Email>(row.email),
    // The roles were checked when they were written (CHECKs mirror core's roles).
    role: row.role as InvitableWorkspaceRole,
    projectId: row.project_id,
    ...(row.project_name === undefined ? {} : { projectName: row.project_name }),
    projectRole: row.project_role as ProjectRole | null,
    invitedByUserId: row.invited_by_user_id,
    ...(row.invited_by_name === undefined ? {} : { invitedByName: row.invited_by_name }),
    expiresAt: row.expires_at,
    acceptedAt: row.accepted_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  };
}

/** A new invitation's columns, with the hash of its token (accepted and revoked start empty). */
export function invitationToRow(
  invitation: Invitation,
  tokenHash: string,
): Insertable<Database["workspace_invitations"]> {
  return {
    id: invitation.id,
    workspace_id: invitation.workspaceId,
    email: invitation.email,
    role: invitation.role,
    project_id: invitation.projectId,
    project_role: invitation.projectRole,
    token_hash: tokenHash,
    invited_by_user_id: invitation.invitedByUserId,
    expires_at: invitation.expiresAt,
    created_at: invitation.createdAt,
  };
}
