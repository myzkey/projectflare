/**
 * An API token's row and core's ApiToken entity, both ways, for D1 and PostgreSQL alike (the same columns): the one
 * place that knows `api_tokens`' columns (snake_case, the projects it is limited to as JSON text).
 */
import type { ProjectRole } from "@projectflare/core/domain/access";
import type { ApiToken, TokenAccessLevel } from "@projectflare/core/domain/api-token";
import type { StoredApiToken } from "@projectflare/core/ports/api-tokens";
import type { Insertable } from "kysely";
import type { Database } from "../database";

type ApiTokenColumns = Database["api_tokens"];

/** A token as a read gives it: every column but its hash. */
export type ApiTokenRow = {
  id: string;
  workspace_id: string;
  user_id: string;
  name: string;
  token_prefix: string;
  access_level: string;
  purpose: string;
  project_ids_json: string | null;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
};

export const apiTokenColumns = [
  "id",
  "workspace_id",
  "user_id",
  "name",
  "token_prefix",
  "access_level",
  "purpose",
  "project_ids_json",
  "expires_at",
  "revoked_at",
  "last_used_at",
  "created_at",
] as const;

/** A broken list restricts to nothing rather than to everything. */
function parseIds(json: string | null): string[] | null {
  if (json === null) return null;
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function apiTokenFromRow(row: ApiTokenRow): ApiToken {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    userId: row.user_id,
    name: row.name,
    tokenPrefix: row.token_prefix,
    // Checked when it was written (a CHECK mirrors core's levels).
    accessLevel: row.access_level as TokenAccessLevel,
    // Anything but a known purpose reads as the narrow one, never as a general token.
    purpose: row.purpose === "general" ? "general" : "ai_activity",
    projectIds: parseIds(row.project_ids_json),
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at,
  };
}

/** A new token's columns (it is neither revoked nor used yet). */
export function apiTokenToRow(token: StoredApiToken): Insertable<ApiTokenColumns> {
  return {
    id: token.id,
    workspace_id: token.workspaceId,
    user_id: token.userId,
    name: token.name,
    token_hash: token.tokenHash,
    token_prefix: token.tokenPrefix,
    access_level: token.accessLevel,
    purpose: token.purpose,
    project_ids_json: token.projectIds ? JSON.stringify(token.projectIds) : null,
    expires_at: token.expiresAt,
    created_at: token.createdAt,
  };
}

/** A project of the organization with the user's role in it, as the token use cases read it. */
export function tokenProjectRoleFromRow(row: { project_id: string; role: string | null }) {
  return { projectId: row.project_id, role: row.role as ProjectRole | null };
}
