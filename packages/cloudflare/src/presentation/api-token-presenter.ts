/**
 * How HTTP shows an API token: core's ApiToken as the JSON clients have always read (snake_case keys, which `json()`
 * turns into camelCase on the way out, as it does for every answer). Never its hash. The one place that knows this
 * shape.
 */
import type { ApiToken, TokenAccessLevel, TokenPurpose } from "@projectflare/core/domain/api-token";

export type ApiTokenJson = {
  id: string;
  workspace_id: string;
  user_id: string;
  name: string;
  token_prefix: string;
  access_level: TokenAccessLevel;
  purpose: TokenPurpose;
  project_ids: string[] | null;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
};

export function presentApiToken(token: ApiToken): ApiTokenJson {
  return {
    id: token.id,
    workspace_id: token.workspaceId,
    user_id: token.userId,
    name: token.name,
    token_prefix: token.tokenPrefix,
    access_level: token.accessLevel,
    purpose: token.purpose,
    project_ids: token.projectIds,
    expires_at: token.expiresAt,
    revoked_at: token.revokedAt,
    last_used_at: token.lastUsedAt,
    created_at: token.createdAt,
  };
}

export function presentApiTokens(tokens: ApiToken[]): ApiTokenJson[] {
  return tokens.map(presentApiToken);
}
