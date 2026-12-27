import { invalid, type Name, parseName } from "./values";

/**
 * Who may do what.
 *
 * Organization (workspace) roles: owners and admins manage the organization, its members and every project.
 * Members only see the projects they were added to, with a project role there:
 * admin (members and settings), editor (tasks, comments, wiki) or viewer (read only).
 */
export const workspaceRoles = ["owner", "admin", "member"] as const;
export type WorkspaceRole = (typeof workspaceRoles)[number];

export const projectRoles = ["admin", "editor", "viewer"] as const;
export type ProjectRole = (typeof projectRoles)[number];

/** Roles an invitation can give: an owner is made by changing a member's role afterwards. */
export const invitableWorkspaceRoles = ["admin", "member"] as const;
export type InvitableWorkspaceRole = (typeof invitableWorkspaceRoles)[number];

export const invitationLifetimeDays = 7;

const projectRank: Record<ProjectRole, number> = { viewer: 1, editor: 2, admin: 3 };

export function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return typeof value === "string" && (workspaceRoles as readonly string[]).includes(value);
}

export function isProjectRole(value: unknown): value is ProjectRole {
  return typeof value === "string" && (projectRoles as readonly string[]).includes(value);
}

export function isWorkspaceAdmin(role: WorkspaceRole | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

/** The role a user acts with in a project: organization admins are project admins everywhere. */
export function effectiveProjectRole(
  workspaceRole: WorkspaceRole | null | undefined,
  projectRole: ProjectRole | null | undefined,
): ProjectRole | null {
  if (!workspaceRole) return null;
  if (isWorkspaceAdmin(workspaceRole)) return "admin";
  return projectRole ?? null;
}

/** Whether someone with these roles can open the project (and so be assigned its tasks): see effectiveProjectRole. */
export function canOpenProject(
  workspaceRole: WorkspaceRole | null | undefined,
  projectRole: ProjectRole | null | undefined,
): boolean {
  return effectiveProjectRole(workspaceRole, projectRole) !== null;
}

/** Things that belong to one project: who may reach them is decided by the role in that project. */
export type ProjectResourceKind = "task" | "wiki_page" | "attachment";

/**
 * The people of a project as its member list shows them, from the organization's members and their project roles
 * (the order given is kept): organization admins are listed as project admins, members only with a project role.
 */
export function projectMembersOf<T extends { workspace_role: WorkspaceRole; project_role: ProjectRole | null }>(
  memberships: T[],
): (Omit<T, "project_role"> & { role: ProjectRole })[] {
  return memberships.flatMap(({ project_role, ...membership }) => {
    const role = effectiveProjectRole(membership.workspace_role, project_role);
    return role ? [{ ...membership, role }] : [];
  });
}

export function hasProjectRole(role: ProjectRole | null | undefined, required: ProjectRole): boolean {
  return Boolean(role) && projectRank[role as ProjectRole] >= projectRank[required];
}

/**
 * Why an organization role change is not allowed, or null when it is.
 * Only owners make or unmake owners, and an organization always keeps at least one owner.
 */
export function workspaceRoleChangeError(input: {
  actorRole: WorkspaceRole | null;
  currentRole: WorkspaceRole;
  nextRole: WorkspaceRole | null;
  ownerCount: number;
}): string | null {
  if (!isWorkspaceAdmin(input.actorRole)) return "forbidden";
  if ((input.currentRole === "owner" || input.nextRole === "owner") && input.actorRole !== "owner") {
    return "owner_required";
  }
  if (input.currentRole === "owner" && input.nextRole !== "owner" && input.ownerCount <= 1) return "last_owner";
  return null;
}

export function normalizeEmail(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export function invitationExpiry(now: string): string {
  return new Date(Date.parse(now) + invitationLifetimeDays * 24 * 60 * 60 * 1000).toISOString();
}

/** An invitation can be used until it is accepted, revoked or expired. */
export function isInvitationOpen(
  invitation: { accepted_at: string | null; revoked_at: string | null; expires_at: string },
  now: string,
): boolean {
  return !invitation.accepted_at && !invitation.revoked_at && Date.parse(invitation.expires_at) > Date.parse(now);
}

/** The longest name a person goes by here, in characters. */
export const personNameMaxLength = 80;

/**
 * A person's name as sent (their profile, the owner a control plane provisions): runs of spaces become one, then a
 * Name of at most 80 characters. Anything else is 400 `invalid_name`.
 */
export function parsePersonName(value: unknown, field = "name"): Name {
  const code = "invalid_name";
  if (typeof value !== "string") invalid(code, field);
  const codes = { type: code, invalid: code, tooLong: code, required: code };
  return parseName(value.replace(/\s+/g, " "), { field, max: personNameMaxLength, codes });
}
