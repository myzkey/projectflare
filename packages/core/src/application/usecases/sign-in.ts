/**
 * Signing in (docs/limits.md, docs/backup.md): what it may write is decided here, whatever proved the identity. While
 * a restore runs nobody signs in; while the instance is read-only a known user signs in as they are, nothing is
 * recorded and invitations wait, and someone new is refused until the instance is active again.
 */
import { personNameFromIdentity } from "../../domain/access";
import { ApplicationError } from "../../domain/errors";
import { instanceReadOnly, isWritable } from "../../domain/instance";
import type { EmailSignInPorts, IdentitySignInPorts, ProviderIdentity } from "../../ports/sign-in";
import type { SignedInUser, UserProfile } from "../../ports/users";
import { admitSignedInUserUseCase } from "./manage-members";

export type SignInResult = {
  user: UserProfile;
  /** Open invitations were left open: accepting them would pass the instance's member limit. */
  invitationsWaiting: boolean;
};

/**
 * How someone signed in by email joins: through Cloudflare Access (open invitations, and the first user of a fresh
 * installation owns its organization), or as the local development user, who owns the demo organization.
 */
export type EmailAdmission =
  | { kind: "access"; workspaceId: string; onlyEmail: string | null }
  | { kind: "development"; workspaceId: string };

const localPart = (email: string) => email.split("@")[0] ?? email;

const profileOf = ({ id, email, name }: UserProfile): UserProfile => ({ id, email, name });

/** A sign-in by a verified email (Cloudflare Access, or the development user). */
export async function signInByEmailUseCase(
  identity: { email: string; name: string; group: string | null },
  admission: EmailAdmission,
  ports: EmailSignInPorts,
): Promise<SignInResult> {
  // The restored rows must be the only ones, and its organization must not get a first owner.
  if (await ports.restores.inProgress()) throw new ApplicationError("restore_in_progress", 503);
  if (!isWritable(await ports.settings.read())) {
    const stored = await ports.users.findByEmail(identity.email);
    if (!stored) throw instanceReadOnly();
    return { user: { ...stored, name: stored.name || localPart(identity.email) }, invitationsWaiting: false };
  }
  // The id is used only if this is a new user: one signed in before is found by email and keeps its id. The name
  // Access sends is cut to a person's name (personNameFromIdentity), never refused.
  const name = personNameFromIdentity(identity.name, localPart(identity.email));
  const user = await ports.users.recordSignIn({ id: ports.userIds.create(), ...identity, name });
  if (admission.kind === "development") {
    // The local user owns the demo organization from their first request, and later requests write nothing while
    // they belong to an organization. One who belongs to none (removed from all) owns it again: the development user
    // must always be able to get in.
    if (!user.belongsToOrganization) {
      await ports.members.members.addWorkspaceMember(admission.workspaceId, user.id, "owner");
    }
    return { user: profileOf(user), invitationsWaiting: false };
  }
  const bootstrap = { workspaceId: admission.workspaceId, onlyEmail: admission.onlyEmail };
  return { user: profileOf(user), invitationsWaiting: await admit(user, bootstrap, ports) };
}

/**
 * A sign-in by an identity provider's verified ID token (managed mode): the user bound to its issuer and subject,
 * created on its first sign-in. Never merged into a user found by email: an email another user has is refused
 * (403 `identity_email_in_use`). Open invitations for the email are accepted; nobody becomes owner by signing in.
 */
export async function signInWithIdentityUseCase(
  identity: ProviderIdentity & { email: string; name: string | null },
  ports: IdentitySignInPorts,
): Promise<SignInResult> {
  const writable = isWritable(await ports.settings.read());
  const user = await bindIdentity(identity, writable, ports);
  if (!writable) return { user: profileOf(user), invitationsWaiting: false };
  return { user: profileOf(user), invitationsWaiting: await admit(user, null, ports) };
}

async function bindIdentity(
  identity: ProviderIdentity & { email: string; name: string | null },
  writable: boolean,
  ports: IdentitySignInPorts,
): Promise<SignedInUser> {
  // The provider's name, cut to a person's name (personNameFromIdentity): a sign-in is never refused for it.
  const fallbackName = personNameFromIdentity(identity.name, localPart(identity.email));
  const found = await ports.users.findByIdentity(identity);
  if (found) {
    // The provider's email follows a change there, unless another user has it already (not while read-only).
    if (writable && found.email !== identity.email && !(await ports.users.emailInUse(identity.email))) {
      await ports.users.updateEmail(found.id, identity.email);
      return { ...signedIn(found, fallbackName), email: identity.email };
    }
    return signedIn(found, fallbackName);
  }
  if (await ports.users.emailInUse(identity.email)) throw new ApplicationError("identity_email_in_use", 403);
  // Read-only: a new user cannot be written; they sign in once the instance is active again.
  if (!writable) throw instanceReadOnly();
  await ports.users.createBound(
    { id: ports.userIds.create(), email: identity.email, name: fallbackName },
    { issuer: identity.issuer, subject: identity.subject },
  );
  // Two first sign-ins at once: the identity is bound to one user, whichever was written.
  const bound = await ports.users.findByIdentity(identity);
  if (!bound) throw new ApplicationError("identity_email_in_use", 403);
  return signedIn(bound, fallbackName);
}

const signedIn = (
  found: { id: string; email: string; name: string | null; belongsToOrganization: boolean },
  fallbackName: string,
): SignedInUser => ({
  id: found.id,
  email: found.email,
  name: found.name || fallbackName,
  belongsToOrganization: found.belongsToOrganization,
});

/**
 * Accepts the user's open invitations (and makes the first owner, with `bootstrap`), each recorded in the audit log.
 * Past the instance's member limit the person still signs in and the invitations stay open until there is room:
 * resolves to true then.
 *
 * Someone who belongs to an organization already has nothing to accept here: admitSignedInUserUseCase adds only
 * people who belong nowhere, and a first owner only to an instance without members. So the ordinary request, by a
 * member, reads nothing more. Whether they are still a member is read on every request, so someone removed is
 * checked again (and joins only by an open invitation), and someone newly invited joins on their next request.
 */
async function admit(
  user: SignedInUser,
  bootstrap: { workspaceId: string; onlyEmail: string | null } | null,
  ports: EmailSignInPorts | IdentitySignInPorts,
): Promise<boolean> {
  if (user.belongsToOrganization) return false;
  let joined: Awaited<ReturnType<typeof admitSignedInUserUseCase>>;
  try {
    joined = await admitSignedInUserUseCase(user, bootstrap, ports.members);
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "limit_reached") return true;
    throw error;
  }
  for (const { workspaceId, invitationId, role } of joined) {
    await ports.audit.record({
      workspaceId,
      actorUserId: user.id,
      actorType: "user",
      source: "ui",
      operationId: crypto.randomUUID(),
      action: invitationId ? "invitation.accept" : "workspace.first_owner",
      targetType: invitationId ? "invitation" : "user",
      targetId: invitationId ?? user.id,
      outcome: "success",
      metadata: { role },
    });
  }
  return false;
}
