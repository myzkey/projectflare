import { ApplicationError } from "./errors";
import { type Email, invalid, type Name, parseEmail, parseName } from "./values";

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

/** Roles an invitation can give, the usual one first: an owner is made by changing a member's role afterwards. */
export const invitableWorkspaceRoles = ["member", "admin"] as const;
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
export function projectMembersOf<T extends { workspaceRole: WorkspaceRole; projectRole: ProjectRole | null }>(
  memberships: T[],
): (Omit<T, "projectRole"> & { role: ProjectRole })[] {
  return memberships.flatMap(({ projectRole, ...membership }) => {
    const role = effectiveProjectRole(membership.workspaceRole, projectRole);
    return role ? [{ ...membership, role }] : [];
  });
}

export function hasProjectRole(role: ProjectRole | null | undefined, required: ProjectRole): boolean {
  return Boolean(role) && projectRank[role as ProjectRole] >= projectRank[required];
}

/**
 * Whether someone with `actorRole` may give or take away `role` in the organization: its admins change roles, and
 * only owners make or unmake owners.
 */
export function canChangeWorkspaceRole(actorRole: WorkspaceRole | null, role: WorkspaceRole | null): boolean {
  return isWorkspaceAdmin(actorRole) && (role !== "owner" || actorRole === "owner");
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
  if (
    !canChangeWorkspaceRole(input.actorRole, input.currentRole) ||
    !canChangeWorkspaceRole(input.actorRole, input.nextRole)
  ) {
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
  invitation: { acceptedAt: string | null; revokedAt: string | null; expiresAt: string },
  now: string,
): boolean {
  return !invitation.acceptedAt && !invitation.revokedAt && Date.parse(invitation.expiresAt) > Date.parse(now);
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

/** `value` as a person's name with a longer one cut to `personNameMaxLength` (never halving a character); or null. */
function cutPersonName(value: string | null | undefined): Name | null {
  if (!value) return null;
  let name = value.replace(/\s+/g, " ").trim().slice(0, personNameMaxLength);
  if (/[\uD800-\uDBFF]$/.test(name)) name = name.slice(0, -1);
  try {
    return parsePersonName(name);
  } catch {
    return null;
  }
}

/**
 * The name a person signing in gets from their identity (an identity provider's ID token, Cloudflare Access): a
 * person's name (parsePersonName), never a refusal, since the person cannot change what the provider sends. A name
 * longer than `personNameMaxLength` is cut to it; one that is no valid name (blank, control characters, broken text)
 * gives way to `fallback` (the email's local part), made the same way; "" when neither is one.
 */
export function personNameFromIdentity(value: string | null | undefined, fallback: string): Name | "" {
  return cutPersonName(value) ?? cutPersonName(fallback) ?? "";
}

/** The person a control plane names (the owner it provisions, an identity it links): their identity and profile. */
export type ProvisionedIdentity = { issuer: string; subject: string; email: Email; name: Name | null };

/**
 * The person a control plane sends (docs/adr/0001-managed-mode-authentication.md): an identity of this instance's
 * issuer (400 `issuer_mismatch`), a subject of at most 255 characters (400 `subject_required`), an email (400
 * `email_required`) and a person's name (parsePersonName), null when left out or blank.
 */
export function parseProvisionedIdentity(value: unknown, issuer: string): ProvisionedIdentity {
  const person = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const text = (field: unknown) => (typeof field === "string" ? field.trim() : "");
  const sentIssuer = text(person.issuer);
  const subject = text(person.subject);
  if (sentIssuer !== issuer) throw new ApplicationError("issuer_mismatch", 400);
  if (!subject || subject.length > 255) throw new ApplicationError("subject_required", 400);
  const email = parseEmail(person.email, {
    field: "email",
    codes: { type: "email_required", invalid: "email_required" },
  });
  const blank =
    person.name === undefined || person.name === null || (typeof person.name === "string" && !person.name.trim());
  return { issuer: sentIssuer, subject, email, name: blank ? null : parsePersonName(person.name) };
}
