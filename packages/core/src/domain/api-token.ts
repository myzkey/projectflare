import type { ProjectRole } from "./access";
import { ApplicationError } from "./errors";

/**
 * API tokens let an agent (an MCP client) act as the user who created them, in one organization.
 * A token never grants more than the user's own roles: it can only narrow them, to reading or to some projects.
 */
export const tokenAccessLevels = ["read", "write"] as const;
export type TokenAccessLevel = (typeof tokenAccessLevels)[number];

/**
 * What a token is for. `general`: Remote MCP and the CLI, as every token so far. `ai_activity`: only reporting AI
 * Activity to the projects it names (#94): it lists and runs no other tool, reads nothing and manages nothing.
 */
export const tokenPurposes = ["general", "ai_activity"] as const;
export type TokenPurpose = (typeof tokenPurposes)[number];

export const maxTokenLifetimeDays = 365;
export const defaultTokenLifetimeDays = 90;
const maxRestrictedProjects = 100;

export type ApiToken = {
  id: string;
  workspaceId: string;
  userId: string;
  name: string;
  tokenPrefix: string;
  accessLevel: TokenAccessLevel;
  purpose: TokenPurpose;
  projectIds: string[] | null;
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
};

/** What a request made with a token may reach, on top of the user's roles. */
export type TokenRestriction = {
  tokenId: string;
  workspaceId: string;
  accessLevel: TokenAccessLevel;
  purpose: TokenPurpose;
  projectIds: string[] | null;
};

export type ApiTokenInput = {
  name?: unknown;
  accessLevel?: unknown;
  purpose?: unknown;
  projectIds?: unknown;
  expiresInDays?: unknown;
};

/** The longest token name kept: a longer one is cut to it. */
export const apiTokenNameMaxLength = 80;

export function normalizeApiTokenInput(input: ApiTokenInput, now: Date) {
  const name = typeof input.name === "string" ? input.name.trim().slice(0, apiTokenNameMaxLength) : "";
  if (!name) throw new ApplicationError("token_name_required", 400);
  const purpose = input.purpose ?? "general";
  if (!tokenPurposes.includes(purpose as TokenPurpose)) throw new ApplicationError("invalid_token_purpose", 400);
  // A recording token writes (its reports) and nothing else; it is never read-only.
  const accessLevel = input.accessLevel ?? (purpose === "ai_activity" ? "write" : "read");
  if (!tokenAccessLevels.includes(accessLevel as TokenAccessLevel)) {
    throw new ApplicationError("invalid_token_access_level", 400);
  }
  if (purpose === "ai_activity" && accessLevel !== "write") {
    throw new ApplicationError("invalid_token_access_level", 400);
  }
  let projectIds: string[] | null = null;
  if (input.projectIds !== undefined && input.projectIds !== null) {
    if (!Array.isArray(input.projectIds) || input.projectIds.some((id) => typeof id !== "string" || !id.trim())) {
      throw new ApplicationError("invalid_token_projects", 400);
    }
    projectIds = [...new Set(input.projectIds.map((id: string) => id.trim()))];
    if (!projectIds.length || projectIds.length > maxRestrictedProjects) {
      throw new ApplicationError("invalid_token_projects", 400);
    }
  }
  // A recording token names the projects it reports to: never every project its user can open.
  if (purpose === "ai_activity" && !projectIds) throw new ApplicationError("ai_activity_token_projects_required", 400);
  const days = input.expiresInDays ?? defaultTokenLifetimeDays;
  if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > maxTokenLifetimeDays) {
    throw new ApplicationError("invalid_token_expiry", 400);
  }
  const expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
  return {
    name,
    accessLevel: accessLevel as TokenAccessLevel,
    purpose: purpose as TokenPurpose,
    projectIds,
    expiresAt,
  };
}

/** Why a stored token cannot be used now, or null. */
export function unusableTokenReason(token: Pick<ApiToken, "revokedAt" | "expiresAt">, now: Date): string | null {
  if (token.revokedAt) return "token_revoked";
  if (Date.parse(token.expiresAt) <= now.getTime()) return "token_expired";
  return null;
}

export function tokenRestrictionOf(token: ApiToken): TokenRestriction {
  return {
    tokenId: token.id,
    workspaceId: token.workspaceId,
    accessLevel: token.accessLevel,
    purpose: token.purpose,
    projectIds: token.projectIds,
  };
}

/**
 * Whether the token lets the request reach the project with the role it needs. Out of reach answers like a
 * project that does not exist (not_found), so a narrowed token does not learn about other projects.
 */
export function tokenProjectAccessError(
  restriction: TokenRestriction,
  project: { id: string; workspaceId: string | null },
  required: ProjectRole,
): "project_not_found" | "token_read_only" | null {
  if (project.workspaceId && project.workspaceId !== restriction.workspaceId) return "project_not_found";
  if (restriction.projectIds && !restriction.projectIds.includes(project.id)) return "project_not_found";
  if (required !== "viewer" && restriction.accessLevel !== "write") return "token_read_only";
  return null;
}
