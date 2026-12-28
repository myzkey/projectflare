/**
 * Managed mode's provisioning (docs/adr/0001-managed-mode-authentication.md): the control plane makes one identity
 * the owner of the instance, once, and links identities to people who signed in before (through Access). Nobody else
 * ever becomes owner this way.
 */
import { parseProvisionedIdentity } from "../../domain/access";
import { ApplicationError } from "../../domain/errors";
import type { AuditLog } from "../../ports/audit";
import type { IdentityLinkPorts, ProvisioningPorts } from "../../ports/provisioning";

/** The instance a request is for: its id, its identity provider's issuer and the organization its owner owns. */
export type ManagedInstance = { instanceId: string; issuer: string; workspaceId: string };

const localPart = (email: string) => email.split("@")[0] ?? email;

async function recordSystem(
  audit: AuditLog,
  instance: ManagedInstance,
  action: string,
  userId: string,
  metadata: Record<string, unknown>,
) {
  await audit.record({
    workspaceId: instance.workspaceId,
    actorUserId: null,
    actorType: "system",
    source: "api",
    operationId: crypto.randomUUID(),
    action,
    targetType: "user",
    targetId: userId,
    outcome: "success",
    metadata,
  });
}

/**
 * Makes the given identity the owner of this instance, once. The record is claimed only if absent, so concurrent and
 * repeated calls agree on one owner: a repeat for the same owner answers again, one for another owner is refused
 * (409 `already_provisioned`). An identity bound already keeps its user (a member becomes owner); a new one whose
 * email another user has is refused (409 `identity_email_in_use`), never merged.
 */
export async function provisionInstanceUseCase(
  body: { instanceId?: unknown; owner?: unknown } | null,
  instance: ManagedInstance,
  ports: ProvisioningPorts,
) {
  if (body?.instanceId !== instance.instanceId) throw new ApplicationError("instance_mismatch", 409);
  const owner = parseProvisionedIdentity(body.owner, instance.issuer);
  const known = await ports.users.findByIdentity(owner);
  if (!known && (await ports.users.emailInUse(owner.email))) throw new ApplicationError("identity_email_in_use", 409);
  const record = await ports.provisioning.claim({
    instanceId: instance.instanceId,
    ownerIssuer: owner.issuer,
    ownerSubject: owner.subject,
    ownerUserId: known?.id ?? ports.userIds.create(),
  });
  if (
    !record ||
    record.instanceId !== instance.instanceId ||
    record.ownerIssuer !== owner.issuer ||
    record.ownerSubject !== owner.subject
  ) {
    throw new ApplicationError("already_provisioned", 409);
  }

  // Whichever call wrote the record, its user id is the owner's; the rest is idempotent.
  const userId = record.ownerUserId;
  await ports.provisioning.ensureUser(
    { id: userId, email: owner.email, name: owner.name ?? localPart(owner.email) },
    { issuer: owner.issuer, subject: owner.subject },
  );
  const role = await ports.provisioning.roleOf(instance.workspaceId, userId);
  if (!role) {
    await ports.provisioning.addOwner(instance.workspaceId, userId);
    await recordSystem(ports.audit, instance, "instance.provisioned", userId, { instanceId: instance.instanceId });
  } else if (role !== "owner") {
    await ports.provisioning.makeOwner(instance.workspaceId, userId);
  }
  return { provisioned: true, instanceId: instance.instanceId, ownerUserId: userId };
}

/**
 * Links an identity to the existing user with an email (a person moved from Access sign-in), once. An identity bound
 * already stays with its user (409 `identity_in_use` for another); a user keeps one identity per issuer (409
 * `user_has_identity`).
 */
export async function linkIdentityUseCase(body: unknown, instance: ManagedInstance, ports: IdentityLinkPorts) {
  const person = parseProvisionedIdentity(body, instance.issuer);
  const identity = { issuer: person.issuer, subject: person.subject };
  const userId = await ports.users.userIdOfEmail(person.email);
  if (!userId) throw new ApplicationError("user_not_found", 404);
  const bound = await ports.users.findByIdentity(identity);
  if (bound) {
    if (bound.id !== userId) throw new ApplicationError("identity_in_use", 409);
    return { linked: true, userId };
  }
  if (await ports.users.hasIdentityOf(userId, identity.issuer)) throw new ApplicationError("user_has_identity", 409);
  await ports.users.link(identity, userId);
  // Linked concurrently to another user: theirs.
  const linked = await ports.users.findByIdentity(identity);
  if (linked?.id !== userId) throw new ApplicationError("identity_in_use", 409);
  await recordSystem(ports.audit, instance, "identity.linked", userId, { issuer: identity.issuer });
  return { linked: true, userId };
}
