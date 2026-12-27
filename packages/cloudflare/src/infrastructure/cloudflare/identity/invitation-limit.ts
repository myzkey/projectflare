/**
 * Joining by invitation past the instance's member limit (docs/limits.md): the person still signs in, and the
 * invitation stays open until there is room (sign-in.ts). Logged, so an operator sees why.
 */
export function warnInvitationsWaiting() {
  console.warn("invitation not accepted: member limit reached");
}
