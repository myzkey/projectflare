import type { AuditLog } from "./audit";
import type { InstanceStatePorts } from "./instance";
import type { MemberUseCasePorts } from "./members";
import type { UserProfile, UserRepository } from "./users";

/** Whether a restore is running (docs/backup.md): while it does, its rows must be the only ones. */
export type RestoreStatus = { inProgress(): Promise<boolean> };

/** A user as stored: the name may be missing (sign-in falls back to the email's local part). */
export type StoredUser = { id: string; email: string; name: string | null };

/** Users found by email (Cloudflare Access, development). */
export type EmailUserRepository = Pick<UserRepository, "recordSignIn"> & {
  /** The user with this email whatever its case, or null. Writes nothing. */
  findByEmail(email: string): Promise<StoredUser | null>;
};

export type ProviderIdentity = { issuer: string; subject: string };

/** Users bound to an identity provider's issuer and subject (managed mode). */
export type IdentityUserRepository = {
  /** The bound user, and (in the same query) whether they belong to any organization. */
  findByIdentity(identity: ProviderIdentity): Promise<(StoredUser & { belongsToOrganization: boolean }) | null>;
  /** Whether any user has this email, whatever its case. */
  emailInUse(email: string): Promise<boolean>;
  /** Changes the user's email; best effort: a failure leaves it as it was. */
  updateEmail(userId: string, email: string): Promise<void>;
  /** Creates the user, bound to the identity. When another sign-in bound the identity first, it stays theirs. */
  createBound(user: UserProfile, identity: ProviderIdentity): Promise<void>;
};

type SignInPorts = InstanceStatePorts & {
  /** A new user's id. */
  userIds: { create(): string };
  members: MemberUseCasePorts;
  audit: AuditLog;
};

export type EmailSignInPorts = SignInPorts & { restores: RestoreStatus; users: EmailUserRepository };
export type IdentitySignInPorts = SignInPorts & { users: IdentityUserRepository };
