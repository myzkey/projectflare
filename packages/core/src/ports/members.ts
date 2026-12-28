import type { InvitableWorkspaceRole, ProjectResourceKind, ProjectRole, WorkspaceRole } from "../domain/access";
import type { Workspace } from "../domain/project";
import type { Email, Name } from "../domain/values";
import type { LimitPorts } from "./instance";
import type { Clock } from "./clock";

/**
 * One person of the organization with their role there. camelCase, whatever the database's columns (the
 * repository's workspace-mapper) or the JSON clients read (presentation/workspace-presenter.ts).
 */
export type WorkspaceMember = {
  userId: string;
  email: string;
  name: string | null;
  role: WorkspaceRole;
  /** When they joined the organization. */
  createdAt: string;
};

/** One organization the user belongs to, with their role there. */
export type UserWorkspaceRole = { workspaceId: string; role: WorkspaceRole };

/** One project the user has a role in (as a fact: what it lets them do is the domain's). */
export type UserProjectRole = { projectId: string; role: ProjectRole };

/** A person found by their email (any user of the instance, in an organization or not). */
export type KnownUser = { id: string; email: string; name: string | null };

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

/**
 * An invitation to an organization (and, optionally, one of its projects). The fields marked "read with the
 * invitation" are filled when a repository reads it; one made by `inviteMemberUseCase` and not yet read back leaves
 * them out (undefined). Its secret token is never part of it: only the token's hash is stored.
 */
export type Invitation = {
  id: string;
  workspaceId: string;
  /** Read with the invitation: its organization's name. */
  workspaceName?: string;
  /** The invited email, normalized (trimmed, lowercase). */
  email: Email;
  role: InvitableWorkspaceRole;
  projectId: string | null;
  /** Read with the invitation: the project's name (null: no project, or the project is gone). */
  projectName?: string | null;
  projectRole: ProjectRole | null;
  invitedByUserId: string | null;
  /** Read with the invitation: who invited, by name (null: no name, or the user is gone). */
  invitedByName?: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

/** A project of the organization, with one person's project role in it (null: not a member) and their open tasks. */
export type MemberProject = {
  projectId: string;
  name: string;
  slug: string;
  role: ProjectRole | null;
  /** Open tasks (`isOpenTask` in domain/task) assigned to them in the project. */
  openTaskCount: number;
};

/** One project of a member's detail page: they are in it, directly or as an organization admin (viaWorkspace). */
export type MemberProfileProject = {
  projectId: string;
  name: string;
  slug: string;
  role: ProjectRole;
  /** An organization admin, so an admin of every project whatever their project role says. */
  viaWorkspace: boolean;
  openTaskCount: number;
};

/** One person of the organization as their detail page shows them. */
export type MemberProfile = {
  member: WorkspaceMember;
  /** The projects they are in, among those the viewer can see; organization admins are in all of them. */
  projects: MemberProfileProject[];
};

/** Where a user stands in a project, or null when the project does not exist. */
export type ProjectAccess = {
  workspaceId: string;
  workspaceRole: WorkspaceRole | null;
  projectRole: ProjectRole | null;
};

/** Where a user stands in one of several projects asked about at once (listProjectAccess). */
export type ProjectAccessOf = ProjectAccess & { projectId: string };

/** Where one of several users asked about at once stands in a project (listProjectRolesOf). */
export type ProjectRolesOf = { userId: string; workspaceRole: WorkspaceRole; projectRole: ProjectRole | null };

export type { ProjectResourceKind };

export type MemberRepository = {
  findWorkspace(workspaceId: string): Promise<Workspace | null>;
  updateWorkspace(workspaceId: string, patch: { name: Name }): Promise<void>;
  /** Makes the user the owner if nobody is a member of anything yet: of several at once, one. */
  addFirstOwner(workspaceId: string, userId: string): Promise<void>;
  countWorkspaceMembers(): Promise<number>;
  findWorkspaceRole(workspaceId: string, userId: string): Promise<WorkspaceRole | null>;
  listUserWorkspaceRoles(userId: string): Promise<UserWorkspaceRole[]>;
  findProjectAccess(projectId: string, userId: string): Promise<ProjectAccess | null>;
  /**
   * findProjectAccess for many projects in one query (as facts: what they let the user do is the domain's). Projects
   * that do not exist are left out; the order is not defined.
   */
  listProjectAccess(projectIds: readonly string[], userId: string): Promise<ProjectAccessOf[]>;
  /** The project a task, wiki page, attachment or notification belongs to, or null when it does not exist. */
  findProjectIdOf(kind: ProjectResourceKind, id: string): Promise<string | null>;
  /** The user's project roles, wherever they have one (as a fact: what it lets them do is the domain's). */
  listUserProjectRoles(userId: string): Promise<UserProjectRole[]>;
  listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMember[]>;
  /** Every project of the organization, with the user's role in it and their open tasks there, by name. */
  listMemberProjects(workspaceId: string, userId: string): Promise<MemberProject[]>;
  findWorkspaceMember(workspaceId: string, userId: string): Promise<WorkspaceMember | null>;
  findUserByEmail(email: string): Promise<KnownUser | null>;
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
  /**
   * The roles of those of `userIds` who are in the project's organization (as facts: who they make a member is the
   * domain's), read for them only; the others are left out, and the order is not defined.
   */
  listProjectRolesOf(projectId: string, userIds: readonly string[]): Promise<ProjectRolesOf[]>;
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
