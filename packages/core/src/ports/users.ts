/** A person as ProjectFlare knows them: Cloudflare Access gives the email, the rest is theirs to set. */
export type UserProfile = {
  id: string;
  email: string;
  name: string;
};

/**
 * A user as signing in finds them, with whether they belong to any organization: someone who does has been admitted
 * already, so signing in has nothing more to do for them (sign-in.ts).
 */
export type SignedInUser = UserProfile & { belongsToOrganization: boolean };

export type UserRepository = {
  /**
   * Records a sign-in. A new user is created with `id` and `name`; a known one keeps their id and name
   * (they may have renamed themselves), and their Access group is written only when it changed (a sign-in runs on
   * every request: an unchanged one writes nothing). Resolves to the stored user, read in the same query as whether
   * they belong to an organization.
   */
  recordSignIn(input: { id: string; email: string; name: string; group: string | null }): Promise<SignedInUser>;
  updateName(userId: string, name: string): Promise<void>;
  /** The user with this id (a name never set reads as ""), or null. */
  findById(userId: string): Promise<UserProfile | null>;
};

export type UserUseCasePorts = {
  users: UserRepository;
};
