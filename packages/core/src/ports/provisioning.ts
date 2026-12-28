import type { WorkspaceRole } from "../domain/access";
import type { AuditLog } from "./audit";
import type { IdentityUserRepository, ProviderIdentity } from "./sign-in";
import type { UserProfile } from "./users";

/** Who owns a managed instance (docs/adr/0001-managed-mode-authentication.md): one record, written once. */
export type ProvisioningRecord = {
  instanceId: string;
  ownerIssuer: string;
  ownerSubject: string;
  ownerUserId: string;
};

/** The provisioning record and the owner it makes. */
export type ProvisioningRepository = {
  /**
   * Stores the record unless one is stored already (concurrent calls agree on one), and resolves to the stored one:
   * this one or the earlier. Null when none can be read.
   */
  claim(record: ProvisioningRecord): Promise<ProvisioningRecord | null>;
  /** Creates the user and binds the identity to them, each only if absent: what is there stays as it is. */
  ensureUser(user: UserProfile, identity: ProviderIdentity): Promise<void>;
  /** The user's role in the organization, or null when they are not a member. */
  roleOf(workspaceId: string, userId: string): Promise<WorkspaceRole | null>;
  /** Adds the user as the organization's owner (an owner already if a concurrent call added them). */
  addOwner(workspaceId: string, userId: string): Promise<void>;
  /** Changes a member's role to owner. */
  makeOwner(workspaceId: string, userId: string): Promise<void>;
};

/** Users and their identities, for linking an identity to an existing user. */
export type IdentityLinkRepository = Pick<IdentityUserRepository, "findByIdentity"> & {
  /** The id of the user with this email whatever its case, or null. */
  userIdOfEmail(email: string): Promise<string | null>;
  /** Whether the user is bound to an identity of this issuer. */
  hasIdentityOf(userId: string, issuer: string): Promise<boolean>;
  /** Binds the identity to the user; one bound already stays with its user. */
  link(identity: ProviderIdentity, userId: string): Promise<void>;
};

export type ProvisioningPorts = {
  users: Pick<IdentityUserRepository, "findByIdentity" | "emailInUse">;
  provisioning: ProvisioningRepository;
  /** A new user's id. */
  userIds: { create(): string };
  audit: AuditLog;
};

export type IdentityLinkPorts = { users: IdentityLinkRepository; audit: AuditLog };
