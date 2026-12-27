/** A person as ProjectFlare knows them: Cloudflare Access gives the email, the rest is theirs to set. */
export type UserProfile = {
  id: string;
  email: string;
  name: string;
};

export type UserRepository = {
  /**
   * Records a sign-in. A new user is created with `id` and `name`; a known one keeps their id and name
   * (they may have renamed themselves), and their Access group is written only when it changed (a sign-in runs on
   * every request: an unchanged one writes nothing). Resolves to the stored user.
   */
  recordSignIn(input: { id: string; email: string; name: string; group: string | null }): Promise<UserProfile>;
  updateName(userId: string, name: string): Promise<void>;
  /** The user with this id (a name never set reads as ""), or null. */
  findById(userId: string): Promise<UserProfile | null>;
};

export type UserUseCasePorts = {
  users: UserRepository;
};
