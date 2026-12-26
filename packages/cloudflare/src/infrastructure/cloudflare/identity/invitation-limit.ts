import { ApplicationError } from "@projectflare/core/domain/errors";

/**
 * Joining by invitation past the instance's member limit (docs/limits.md): the person still signs in, and the
 * invitation stays open until there is room.
 */
export function keepInvitationsAtLimit(error: unknown): never[] {
  if (error instanceof ApplicationError && error.code === "limit_reached") {
    console.warn("invitation not accepted: member limit reached");
    return [];
  }
  throw error;
}
