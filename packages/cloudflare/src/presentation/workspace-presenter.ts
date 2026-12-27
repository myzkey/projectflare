/**
 * How HTTP shows an organization, its members and its invitations: core's Workspace, WorkspaceMember, MemberProfile
 * and Invitation as the JSON clients have always read (snake_case keys). The one place that knows this shape. HTTP's
 * `json()` turns every key into camelCase on the way out, as it does for every answer.
 */
import type { InvitableWorkspaceRole, ProjectRole, WorkspaceRole } from "@projectflare/core/domain/access";
import type { Workspace } from "@projectflare/core/domain/project";
import type { InvitationResult } from "@projectflare/core/application/usecases/manage-members";
import type { Invitation, MemberProfile, WorkspaceMember } from "@projectflare/core/ports/members";
import type { UserWorkspace } from "@projectflare/core/ports/projects";

/** Only the keys whose value is defined: a field the entity does not carry is not in the JSON. */
function defined<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T;
}

/** An organization as JSON; its onboarding fields only when it was read with them, the caller's role when listed. */
export type WorkspaceJson = {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  onboarded_at?: string | null;
  checklist_dismissed_at?: string | null;
  my_role?: WorkspaceRole;
};

export function presentWorkspace(workspace: Workspace & { myRole?: WorkspaceRole }): WorkspaceJson {
  return defined({
    id: workspace.id,
    name: workspace.name,
    created_at: workspace.createdAt,
    updated_at: workspace.updatedAt,
    onboarded_at: workspace.onboardedAt,
    checklist_dismissed_at: workspace.checklistDismissedAt,
    my_role: workspace.myRole,
  });
}

export function presentUserWorkspaces(workspaces: UserWorkspace[]): WorkspaceJson[] {
  return workspaces.map(presentWorkspace);
}

/** One person of the organization as its member list sends them. */
export type WorkspaceMemberJson = {
  user_id: string;
  email: string;
  name: string | null;
  role: WorkspaceRole;
  created_at: string;
};

export function presentWorkspaceMember(member: WorkspaceMember): WorkspaceMemberJson {
  return {
    user_id: member.userId,
    email: member.email,
    name: member.name,
    role: member.role,
    created_at: member.createdAt,
  };
}

export function presentWorkspaceMembers(members: WorkspaceMember[]): WorkspaceMemberJson[] {
  return members.map(presentWorkspaceMember);
}

/** One person's detail page: the member and the projects they are in. */
export type MemberProfileJson = {
  member: WorkspaceMemberJson;
  projects: {
    project_id: string;
    name: string;
    slug: string;
    role: ProjectRole;
    via_workspace: boolean;
    open_task_count: number;
  }[];
};

export function presentMemberProfile(profile: MemberProfile): MemberProfileJson {
  return {
    member: presentWorkspaceMember(profile.member),
    projects: profile.projects.map((project) => ({
      project_id: project.projectId,
      name: project.name,
      slug: project.slug,
      role: project.role,
      via_workspace: project.viaWorkspace,
      open_task_count: project.openTaskCount,
    })),
  };
}

/** An invitation as JSON (never its token); the names joined with it only when it was read with them. */
export type InvitationJson = {
  id: string;
  workspace_id: string;
  workspace_name?: string;
  email: string;
  role: InvitableWorkspaceRole;
  project_id: string | null;
  project_name?: string | null;
  project_role: ProjectRole | null;
  invited_by_user_id: string | null;
  invited_by_name?: string | null;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

export function presentInvitation(invitation: Invitation): InvitationJson {
  return defined({
    id: invitation.id,
    workspace_id: invitation.workspaceId,
    workspace_name: invitation.workspaceName,
    email: invitation.email,
    role: invitation.role,
    project_id: invitation.projectId,
    project_name: invitation.projectName,
    project_role: invitation.projectRole,
    invited_by_user_id: invitation.invitedByUserId,
    invited_by_name: invitation.invitedByName,
    expires_at: invitation.expiresAt,
    accepted_at: invitation.acceptedAt,
    revoked_at: invitation.revokedAt,
    created_at: invitation.createdAt,
  });
}

export function presentInvitations(invitations: Invitation[]): InvitationJson[] {
  return invitations.map(presentInvitation);
}

/** What inviting (or sending again) answers: the invitation as JSON, with its link and whether email went out. */
export function presentInvitationResult(result: InvitationResult) {
  return { ...result, invitation: result.invitation ? presentInvitation(result.invitation) : null };
}

/**
 * What the invitation page shows to whoever opens the link: not the invitation's ids or who else it concerns, and
 * its project only once joined.
 */
export function presentInvitationPreview(invitation: Invitation & { joined: boolean }) {
  return {
    workspace_name: invitation.workspaceName,
    project_name: invitation.projectName,
    email: invitation.email,
    role: invitation.role,
    project_role: invitation.projectRole,
    invited_by_name: invitation.invitedByName,
    expires_at: invitation.expiresAt,
    project_id: invitation.joined ? invitation.projectId : null,
    joined: invitation.joined,
  };
}

/** What accepting answers: where the person now belongs. */
export function presentAcceptedInvitation(invitation: Invitation) {
  return { workspace_id: invitation.workspaceId, project_id: invitation.projectId };
}
