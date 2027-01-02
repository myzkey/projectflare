/** The organization a fresh installation's first user owns (created by the first migration). */
export const bootstrapWorkspaceId = "ws_demo";

/**
 * The id of a new user: random, like managed mode's. Users are found by email, so it needs no link to the address (an
 * id derived from a short hash of the email let one person's address take another's id and lock them out). Users
 * created by earlier versions keep the ids they have.
 */
export function newUserId(): string {
  return `usr_${crypto.randomUUID().replaceAll("-", "")}`;
}
