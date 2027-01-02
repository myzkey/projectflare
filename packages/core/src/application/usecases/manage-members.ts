import {
  canOpenProject,
  type InvitableWorkspaceRole,
  invitableWorkspaceRoles,
  invitationExpiry,
  isInvitationOpen,
  isProjectRole,
  projectRoles,
  isWorkspaceAdmin,
  isWorkspaceRole,
  normalizeEmail,
  projectMembersOf,
  type ProjectRole,
  type WorkspaceRole,
  workspaceRoleChangeError,
} from "../../domain/access";
import {
  ApplicationError,
  invitationNotFound,
  memberNotFound,
  projectNotFound,
  workspaceNotFound,
} from "../../domain/errors";
import { parseEmail, parseEnum, parseId, parseOptional } from "../../domain/values";
import { type Workspace, workspaceNameOf } from "../../domain/project";
import type {
  Invitation,
  MemberProfile,
  MemberProfileProject,
  MemberUseCasePorts,
  ProjectMember,
  WorkspaceMember,
} from "../../ports/members";
import type { RequestAccess } from "./access-policy";
import { limitPolicy } from "./limit-policy";

type Actor = { id: string; name?: string | null };

async function requireWorkspaceAdmin(workspaceId: string, actor: Actor, ports: MemberUseCasePorts) {
  const role = await ports.members.findWorkspaceRole(workspaceId, actor.id);
  if (!isWorkspaceAdmin(role)) throw new ApplicationError("forbidden", 403);
  return role as WorkspaceRole;
}

// ---- Organization ---------------------------------------------------------------------------

export async function updateWorkspaceUseCase(
  workspaceId: string,
  input: { name?: unknown },
  actor: Actor,
  ports: MemberUseCasePorts,
): Promise<Workspace> {
  await requireWorkspaceAdmin(workspaceId, actor, ports);
  // The same rule as when it was made: blank keeps the name.
  const name = workspaceNameOf(input.name);
  const existing = await ports.members.findWorkspace(workspaceId);
  if (!existing) throw workspaceNotFound();
  if (!name) return existing;
  await ports.members.updateWorkspace(workspaceId, { name });
  const updated = await ports.members.findWorkspace(workspaceId);
  if (!updated) throw workspaceNotFound();
  return updated;
}

export async function listWorkspaceMembersUseCase(
  workspaceId: string,
  actor: Actor,
  ports: MemberUseCasePorts,
): Promise<WorkspaceMember[]> {
  if (!(await ports.members.findWorkspaceRole(workspaceId, actor.id))) throw new ApplicationError("forbidden", 403);
  return ports.members.listWorkspaceMembers(workspaceId);
}

/**
 * One person of the organization: their role and the projects they are in. Any member may look; a viewer who is
 * not an organization admin sees only the projects they are in themselves, so other projects are not revealed.
 */
export async function getWorkspaceMemberUseCase(
  workspaceId: string,
  userId: string,
  actor: Actor,
  ports: MemberUseCasePorts,
): Promise<MemberProfile> {
  const actorRole = await ports.members.findWorkspaceRole(workspaceId, actor.id);
  if (!actorRole) throw new ApplicationError("forbidden", 403);
  const member = await ports.members.findWorkspaceMember(workspaceId, userId);
  if (!member) throw memberNotFound();
  const actorProjectRoles = new Map(
    (await ports.members.listUserProjectRoles(actor.id)).map((row) => [row.projectId, row.role]),
  );
  const viaWorkspace = isWorkspaceAdmin(member.role);
  const projects = (await ports.members.listMemberProjects(workspaceId, userId))
    .filter((row) => canOpenProject(actorRole, actorProjectRoles.get(row.projectId)) && (viaWorkspace || row.role))
    .map((row): MemberProfileProject => ({
      projectId: row.projectId,
      name: row.name,
      slug: row.slug,
      // Organization admins are admins of every project, whatever their project role says.
      role: viaWorkspace ? "admin" : (row.role as ProjectRole),
      viaWorkspace,
      openTaskCount: row.openTaskCount,
    }));
  return { member, projects };
}

export async function changeWorkspaceRoleUseCase(
  workspaceId: string,
  userId: string,
  role: unknown,
  actor: Actor,
  ports: MemberUseCasePorts,
): Promise<WorkspaceMember> {
  if (!isWorkspaceRole(role)) throw new ApplicationError("invalid_role", 400);
  const target = await ports.members.findWorkspaceMember(workspaceId, userId);
  if (!target) throw memberNotFound();
  const error = workspaceRoleChangeError({
    actorRole: await ports.members.findWorkspaceRole(workspaceId, actor.id),
    currentRole: target.role,
    nextRole: role,
    ownerCount: await ports.members.countOwners(workspaceId),
  });
  if (error) throw new ApplicationError(error, error === "last_owner" ? 409 : 403);
  await ports.members.setWorkspaceRole(workspaceId, userId, role);
  return { ...target, role };
}

export async function removeWorkspaceMemberUseCase(
  workspaceId: string,
  userId: string,
  actor: Actor,
  ports: MemberUseCasePorts,
): Promise<void> {
  const target = await ports.members.findWorkspaceMember(workspaceId, userId);
  if (!target) throw memberNotFound();
  const error = workspaceRoleChangeError({
    actorRole: await ports.members.findWorkspaceRole(workspaceId, actor.id),
    currentRole: target.role,
    nextRole: null,
    ownerCount: await ports.members.countOwners(workspaceId),
  });
  if (error) throw new ApplicationError(error, error === "last_owner" ? 409 : 403);
  await removeMembership(workspaceId, target, ports);
}

/**
 * The signed-in person leaves the organization themselves, whatever their role, so nobody can keep them in one
 * against their will. Only its last owner cannot: they make someone else owner first.
 */
export async function leaveWorkspaceUseCase(workspaceId: string, actor: Actor, ports: MemberUseCasePorts) {
  const target = await ports.members.findWorkspaceMember(workspaceId, actor.id);
  if (!target) throw memberNotFound();
  if (target.role === "owner" && (await ports.members.countOwners(workspaceId)) <= 1) {
    throw new ApplicationError("last_owner", 409);
  }
  await removeMembership(workspaceId, target, ports);
}

async function removeMembership(workspaceId: string, target: WorkspaceMember, ports: MemberUseCasePorts) {
  await ports.members.removeWorkspaceMember(workspaceId, target.userId);
  // An invitation still open for the same email would let them back in the next time they sign in.
  const now = ports.clock.now();
  for (const invitation of await ports.members.listOpenInvitationsForEmail(normalizeEmail(target.email), now)) {
    if (invitation.workspaceId === workspaceId) await ports.members.revokeInvitation(invitation.id, now);
  }
}

// ---- Invitations ----------------------------------------------------------------------------

export type InvitationResult = {
  /** "invited": an invitation was created; "added": the user was already in the organization and joined the project. */
  status: "invited" | "added";
  invitation: Invitation | null;
  inviteUrl: string | null;
  emailSent: boolean;
};

export async function inviteMemberUseCase(
  workspaceId: string,
  input: {
    email?: unknown;
    role?: unknown;
    projectId?: unknown;
    projectRole?: unknown;
  },
  actor: Actor,
  context: { baseUrl: string },
  ports: MemberUseCasePorts,
): Promise<InvitationResult> {
  const email = parseEmail(input.email, { field: "email", codes: { type: "invalid_email" } });
  // Left out: a member (and, for a project, an editor); anything sent must be one of the roles.
  const role: InvitableWorkspaceRole =
    parseOptional(input.role, (value) =>
      parseEnum(value, invitableWorkspaceRoles, { field: "role", code: "invalid_role" }),
    ) ?? "member";
  const projectId = parseOptional(input.projectId, (value) => parseId(value, { field: "projectId" })) ?? null;
  const projectRole: ProjectRole | null = projectId
    ? (parseOptional(input.projectRole, (value) =>
        parseEnum(value, projectRoles, { field: "projectRole", code: "invalid_role" }),
      ) ?? "editor")
    : null;

  // Who is in the organization is up to its admins: invitations come from them only. Project admins add people
  // who are already in the organization (setProjectMemberUseCase); they cannot bring new people in.
  const actorRole = await ports.members.findWorkspaceRole(workspaceId, actor.id);
  if (!isWorkspaceAdmin(actorRole)) throw new ApplicationError("forbidden", 403);
  if (projectId) {
    const access = await ports.members.findProjectAccess(projectId, actor.id);
    if (!access || access.workspaceId !== workspaceId) throw projectNotFound();
  }

  const existingUser = await ports.members.findUserByEmail(email);
  if (existingUser && (await ports.members.findWorkspaceRole(workspaceId, existingUser.id))) {
    if (!projectId || !projectRole) throw new ApplicationError("already_member", 409);
    await ports.members.setProjectRole(projectId, existingUser.id, projectRole);
    return { status: "added", invitation: null, inviteUrl: null, emailSent: false };
  }

  const now = ports.clock.now();
  const token = ports.tokens.create();
  const invitation: Invitation = {
    id: ports.ids.create(),
    workspaceId,
    email,
    role,
    projectId,
    projectRole,
    invitedByUserId: actor.id,
    expiresAt: invitationExpiry(now),
    acceptedAt: null,
    revokedAt: null,
    createdAt: now,
  };
  await ports.members.createInvitation(invitation, await ports.tokens.hash(token));
  const saved = (await ports.members.findInvitation(invitation.id)) ?? invitation;
  const inviteUrl = invitationUrl(context.baseUrl, token);
  const emailSent = await sendInvitation(saved, inviteUrl, actor, ports);
  return { status: "invited", invitation: saved, inviteUrl, emailSent };
}

/** Who sends an invitation again or revokes it: the caller, with the API token of the request when it has one. */
type InvitationManager = Actor & Pick<RequestAccess, "token">;

/**
 * The invitation, for an admin of its organization. Its routes name no organization, so the policy lets any
 * signed-in user ask and the rule is here: administering is never done with a token (as `requireWorkspace` has it),
 * and anyone else is told the invitation does not exist, whether it does or not.
 */
async function manageableInvitation(invitationId: string, actor: InvitationManager, ports: MemberUseCasePorts) {
  const invitation = await ports.members.findInvitation(invitationId);
  if (!invitation || actor.token) throw invitationNotFound();
  if (!isWorkspaceAdmin(await ports.members.findWorkspaceRole(invitation.workspaceId, actor.id))) {
    throw invitationNotFound();
  }
  return invitation;
}

/** Sends the invitation again with a fresh link (the old one stops working) and a new expiry. */
export async function resendInvitationUseCase(
  invitationId: string,
  actor: InvitationManager,
  context: { baseUrl: string },
  ports: MemberUseCasePorts,
): Promise<InvitationResult> {
  const invitation = await manageableInvitation(invitationId, actor, ports);
  if (invitation.acceptedAt || invitation.revokedAt) throw new ApplicationError("invitation_closed", 409);

  const token = ports.tokens.create();
  const expiresAt = invitationExpiry(ports.clock.now());
  await ports.members.renewInvitation(invitationId, await ports.tokens.hash(token), expiresAt);
  const renewed = { ...invitation, expiresAt };
  const inviteUrl = invitationUrl(context.baseUrl, token);
  return {
    status: "invited",
    invitation: renewed,
    inviteUrl,
    emailSent: await sendInvitation(renewed, inviteUrl, actor, ports),
  };
}

export async function listInvitationsUseCase(
  workspaceId: string,
  actor: Actor,
  ports: MemberUseCasePorts,
): Promise<Invitation[]> {
  await requireWorkspaceAdmin(workspaceId, actor, ports);
  return ports.members.listOpenInvitations(workspaceId, ports.clock.now());
}

export async function revokeInvitationUseCase(
  invitationId: string,
  actor: InvitationManager,
  ports: MemberUseCasePorts,
) {
  await manageableInvitation(invitationId, actor, ports);
  await ports.members.revokeInvitation(invitationId, ports.clock.now());
}

/**
 * What the invitation page shows. Signing in may already have accepted it (for someone in no organization yet),
 * so the invited person opening their own link sees it as joined rather than as used up.
 */
export async function previewInvitationUseCase(
  token: string,
  user: { email: string } | null,
  ports: MemberUseCasePorts,
): Promise<Invitation & { joined: boolean }> {
  const invitation = await ports.members.findInvitationByTokenHash(await ports.tokens.hash(token));
  if (invitation && isInvitationOpen(invitation, ports.clock.now())) return { ...invitation, joined: false };
  if (invitation?.acceptedAt && user && normalizeEmail(user.email) === invitation.email) {
    return { ...invitation, joined: true };
  }
  throw invitationNotFound();
}

/** Joins the invitation's organization (and project). The signed-in email must be the invited one. */
export async function acceptInvitationUseCase(
  token: string,
  user: { id: string; email: string },
  ports: MemberUseCasePorts,
): Promise<Invitation> {
  const invitation = await previewInvitationUseCase(token, user, ports);
  if (normalizeEmail(user.email) !== invitation.email) throw new ApplicationError("invitation_email_mismatch", 403);
  if (!invitation.joined) await joinByInvitation(invitation, user.id, ports);
  return invitation;
}

/**
 * Run when a user signs in. Someone who belongs to no organization yet joins the ones whose invitations are open
 * for their email, so a newcomer need not follow the email link. Someone who already belongs to one is never added
 * to another without saying so: they accept each invitation on its page (acceptInvitationUseCase).
 * The very first user of a fresh installation becomes the owner of the given organization; with `onlyEmail`, only
 * the person with that email does; with no `bootstrap` (managed mode, whose owner is provisioned), nobody does.
 * Returns what they joined just now.
 */
export async function admitSignedInUserUseCase(
  user: { id: string; email: string },
  bootstrap: { workspaceId: string; onlyEmail?: string | null } | null,
  ports: MemberUseCasePorts,
): Promise<{ workspaceId: string; invitationId: string | null; role: WorkspaceRole }[]> {
  const now = ports.clock.now();
  const joined = [];
  const invitations = await ports.members.listOpenInvitationsForEmail(normalizeEmail(user.email), now);
  // Looked up only when there is something to accept: this runs on every request.
  const newcomer = invitations.length > 0 && (await ports.members.listUserWorkspaceRoles(user.id)).length === 0;
  for (const invitation of newcomer ? invitations : []) {
    await joinByInvitation(invitation, user.id, ports);
    joined.push({ workspaceId: invitation.workspaceId, invitationId: invitation.id, role: invitation.role });
  }
  if (!bootstrap) return joined;
  if (bootstrap.onlyEmail && normalizeEmail(bootstrap.onlyEmail) !== normalizeEmail(user.email)) return joined;
  if ((await ports.members.countWorkspaceMembers()) === 0) {
    await ports.members.addFirstOwner(bootstrap.workspaceId, user.id);
    // Another first sign-in at the same moment may have won.
    const role = await ports.members.findWorkspaceRole(bootstrap.workspaceId, user.id);
    if (role) joined.push({ workspaceId: bootstrap.workspaceId, invitationId: null, role });
  }
  return joined;
}

/**
 * Adds the person to the organization within the instance's member limit (docs/limits.md): a new person counts
 * against it, joining another organization does not.
 */
async function addWorkspaceMember(workspaceId: string, userId: string, role: WorkspaceRole, ports: MemberUseCasePorts) {
  const memberships = await ports.members.listUserWorkspaceRoles(userId);
  if (memberships.some((membership) => membership.workspaceId === workspaceId)) return;
  await limitPolicy(ports.limits).withinInstanceLimit("maxMembers", memberships.length ? 0 : 1, {
    write: () => ports.members.addWorkspaceMember(workspaceId, userId, role),
    undo: () => ports.members.deleteWorkspaceMembership(workspaceId, userId),
  });
}

async function joinByInvitation(invitation: Invitation, userId: string, ports: MemberUseCasePorts) {
  if (!(await ports.members.findWorkspaceRole(invitation.workspaceId, userId))) {
    await addWorkspaceMember(invitation.workspaceId, userId, invitation.role, ports);
  }
  if (invitation.projectId && invitation.projectRole) {
    await ports.members.setProjectRole(invitation.projectId, userId, invitation.projectRole);
  }
  await ports.members.markInvitationAccepted(invitation.id, ports.clock.now());
}

async function sendInvitation(invitation: Invitation, url: string, actor: Actor, ports: MemberUseCasePorts) {
  const workspace = await ports.members.findWorkspace(invitation.workspaceId);
  return ports.mailer.send({
    to: invitation.email,
    workspaceName: workspace?.name ?? invitation.workspaceName ?? "ProjectFlare",
    inviterName: actor.name ?? null,
    projectName: invitation.projectName ?? null,
    url,
    expiresAt: invitation.expiresAt,
  });
}

function invitationUrl(baseUrl: string, token: string) {
  return new URL(`/invite/${encodeURIComponent(token)}`, baseUrl).toString();
}

// ---- Project members ------------------------------------------------------------------------

/**
 * Checks that a task can be assigned to this user: only people who can open the project.
 * Returns the id to store (null to unassign).
 */
export async function assignableUserIdUseCase(
  projectId: string,
  userId: string | null | undefined,
  ports: { members: Pick<MemberUseCasePorts["members"], "findProjectAccess"> },
): Promise<string | null> {
  if (!userId) return null;
  const access = await ports.members.findProjectAccess(projectId, userId);
  if (!access || !canOpenProject(access.workspaceRole, access.projectRole)) {
    throw new ApplicationError("assignee_not_member", 400);
  }
  return userId;
}

/** The people of the project: its members with a project role, and the organization's admins (projectMembersOf). */
async function projectMembers(projectId: string, ports: MemberUseCasePorts): Promise<ProjectMember[]> {
  return projectMembersOf(await ports.members.listProjectMemberships(projectId));
}

/**
 * Which of `userIds` are members of the project now, as its member list counts them (canOpenProject): read for
 * those users only, so that what it reads grows with them and not with the organization.
 */
export async function currentProjectMemberIdsUseCase(
  projectId: string,
  userIds: Iterable<string>,
  ports: Pick<MemberUseCasePorts, "members">,
): Promise<Set<string>> {
  const ids = [...new Set(userIds)];
  if (!ids.length) return new Set();
  const roles = await ports.members.listProjectRolesOf(projectId, ids);
  return new Set(
    roles.filter((role) => canOpenProject(role.workspaceRole, role.projectRole)).map((role) => role.userId),
  );
}

export async function listProjectMembersUseCase(
  projectId: string,
  ports: MemberUseCasePorts,
): Promise<ProjectMember[]> {
  return projectMembers(projectId, ports);
}

/** Adds an organization member to a project or changes their role there. Callers check that the actor is a project admin. */
export async function setProjectMemberUseCase(
  projectId: string,
  sentUserId: unknown,
  role: unknown,
  ports: MemberUseCasePorts,
): Promise<ProjectMember[]> {
  const userId = parseId(sentUserId, { field: "userId" });
  if (!isProjectRole(role)) throw new ApplicationError("invalid_role", 400);
  const access = await ports.members.findProjectAccess(projectId, userId);
  if (!access) throw projectNotFound();
  if (!access.workspaceRole) throw new ApplicationError("not_workspace_member", 409);
  await ports.members.setProjectRole(projectId, userId, role);
  return projectMembers(projectId, ports);
}

export async function removeProjectMemberUseCase(
  projectId: string,
  userId: string,
  ports: MemberUseCasePorts,
): Promise<ProjectMember[]> {
  await ports.members.removeProjectMember(projectId, userId);
  return projectMembers(projectId, ports);
}
