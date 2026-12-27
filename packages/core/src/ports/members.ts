import type { InvitableWorkspaceRole, ProjectResourceKind, ProjectRole, WorkspaceRole } from "../domain/access";
import type { Workspace } from "../domain/project";
import type { Name } from "../domain/values";
import type { LimitPorts } from "./instance";
import type { Clock } from "./clock";

export type WorkspaceMember = {
  user_id: string;
  email: string;
  name: string | null;
  role: WorkspaceRole;
  created_at: string;
};

/**
 * One person of the project as its member list shows them: `role` is the one they act with (projectMembersOf).
 * camelCase, whatever the database's columns (the repository's mapper) or the JSON clients read (a presenter).
 */
export type ProjectMember = {
  userId: string;
  email: string;
  name: string | null;
  role: ProjectRole;
  workspaceRole: WorkspaceRole;
  /** When they joined the project (or the organization, for an admin who never did). */
  createdAt: string;
};

/**
 * One member of a project's organization with their role in the project (null: none). Who of them is in the
 * project is the domain's to decide (projectMembersOf).
 */
export type ProjectMembership = {
  userId: string;
  email: string;
  name: string | null;
  workspaceRole: WorkspaceRole;
  projectRole: ProjectRole | null;
  createdAt: string;
};

export type Invitation = {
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

/** A project of the organization, with one person's project role in it (null: not a member) and their open tasks. */
export type MemberProjectRow = {
  project_id: string;
  name: string;
  slug: string;
  role: ProjectRole | null;
  /** Open tasks (`isOpenTask` in domain/task) assigned to them in the project. */
  open_task_count: number;
};

/** One person of the organization as their detail page shows them. */
export type MemberProfile = {
  member: WorkspaceMember;
  /** The projects they are in, among those the viewer can see; organization admins are in all of them. */
  projects: (Omit<MemberProjectRow, "role"> & { role: ProjectRole; via_workspace: boolean })[];
};

/** Where a user stands in a project, or null when the project does not exist. */
export type ProjectAccess = {
  workspaceId: string;
  workspaceRole: WorkspaceRole | null;
  projectRole: ProjectRole | null;
};

export type { ProjectResourceKind };

export type MemberRepository = {
  findWorkspace(workspaceId: string): Promise<Workspace | null>;
  updateWorkspace(workspaceId: string, patch: { name: Name }): Promise<void>;
  /** Makes the user the owner if nobody is a member of anything yet: of several at once, one. */
  addFirstOwner(workspaceId: string, userId: string): Promise<void>;
  countWorkspaceMembers(): Promise<number>;
  findWorkspaceRole(workspaceId: string, userId: string): Promise<WorkspaceRole | null>;
  listUserWorkspaceRoles(userId: string): Promise<{ workspace_id: string; role: WorkspaceRole }[]>;
  findProjectAccess(projectId: string, userId: string): Promise<ProjectAccess | null>;
  /** The project a task, wiki page, attachment or notification belongs to, or null when it does not exist. */
  findProjectIdOf(kind: ProjectResourceKind, id: string): Promise<string | null>;
  /** The user's project roles, wherever they have one (as a fact: what it lets them do is the domain's). */
  listUserProjectRoles(userId: string): Promise<{ project_id: string; role: ProjectRole }[]>;
  listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMember[]>;
  /** Every project of the organization, with the user's role in it and their open tasks there, by name. */
  listMemberProjects(workspaceId: string, userId: string): Promise<MemberProjectRow[]>;
  findWorkspaceMember(workspaceId: string, userId: string): Promise<WorkspaceMember | null>;
  findUserByEmail(email: string): Promise<{ id: string; email: string; name: string | null } | null>;
  countOwners(workspaceId: string): Promise<number>;
  /** Adds the membership; one that exists already is kept as it is (the use case keeps it within the member limit). */
  addWorkspaceMember(workspaceId: string, userId: string, role: WorkspaceRole): Promise<void>;
  /** Takes back a membership just added (only the membership): used when a limit was passed concurrently. */
  deleteWorkspaceMembership(workspaceId: string, userId: string): Promise<void>;
  setWorkspaceRole(workspaceId: string, userId: string, role: WorkspaceRole): Promise<void>;
  /** Also removes the user from the organization's projects. */
  removeWorkspaceMember(workspaceId: string, userId: string): Promise<void>;
  /**
   * The members of the project's organization with their role in the project, organization owners and admins
   * first, then by project role and name.
   */
  listProjectMemberships(projectId: string): Promise<ProjectMembership[]>;
  setProjectRole(projectId: string, userId: string, role: ProjectRole): Promise<void>;
  removeProjectMember(projectId: string, userId: string): Promise<void>;
  listOpenInvitations(workspaceId: string, now: string): Promise<Invitation[]>;
  listOpenInvitationsForEmail(email: string, now: string): Promise<Invitation[]>;
  findInvitation(invitationId: string): Promise<Invitation | null>;
  findInvitationByTokenHash(tokenHash: string): Promise<Invitation | null>;
  createInvitation(invitation: Invitation, tokenHash: string): Promise<void>;
  renewInvitation(invitationId: string, tokenHash: string, expiresAt: string): Promise<void>;
  revokeInvitation(invitationId: string, now: string): Promise<void>;
  markInvitationAccepted(invitationId: string, now: string): Promise<void>;
};

export type InvitationEmail = {
  to: string;
  workspaceName: string;
  inviterName: string | null;
  projectName: string | null;
  url: string;
  expiresAt: string;
};

export type InvitationMailer = {
  /** Resolves to false when email is not configured or sending failed: the link can still be shared by hand. */
  send(email: InvitationEmail): Promise<boolean>;
};

export type MemberUseCasePorts = {
  ids: { create(): string };
  clock: Clock;
  tokens: { create(): string; hash(token: string): Promise<string> };
  members: MemberRepository;
  mailer: InvitationMailer;
  limits: LimitPorts;
};
