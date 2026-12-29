import { authenticateTokenCallerUseCase } from "@projectflare/core/application/usecases/manage-api-tokens";
import { tokenRestrictionOf } from "@projectflare/core/domain/api-token";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { createApiTokenUseCasePorts, createUserUseCasePorts } from "../../infrastructure/adapters";
import type { Env } from "../../infrastructure/cloudflare/env";
import { createRequestAccess, type RequestAccess } from "./access-control";
import { callerAddress, limitRate } from "./request-guards";

/**
 * The secret sent as `Authorization: Bearer <secret>`, trimmed: "" for an empty one, null without that header or
 * with another scheme. The only reader of a bearer token: `/api/cli/` and `/mcp` take nothing else (`|| null`), a
 * generic webhook also takes `x-projectflare-token` when there is no Bearer header.
 */
export function bearerSecret(request: Request): string | null {
  const header = request.headers.get("authorization");
  return header?.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : null;
}

/** The ways in that take an API token instead of Cloudflare Access (docs/security.md). */
type TokenRealm = "CLI" | "MCP";

/** A token refused: core's code, whether a token was sent at all, and the `www-authenticate` header of the 401. */
export type TokenRefusal = { code: string; sent: boolean; wwwAuthenticate: string };

/**
 * Authenticates a request to a way in that takes an API token: 503 `database_required` without a database (the demo
 * has no tokens), then the caller's address is rate limited (429, thrown) before the token is looked up, so guessing
 * tokens is limited too. The token is checked by core (known, not expired or revoked, its user still a member); a
 * refusal is answered by the caller with a 401, and which check failed goes only to the log, never the token.
 */
export async function authenticateTokenRequest(
  request: Request,
  env: Env,
  realm: TokenRealm,
): Promise<{ access: RequestAccess } | { refused: TokenRefusal }> {
  const ports = createApiTokenUseCasePorts(env);
  const users = createUserUseCasePorts(env);
  if (!ports || !users) throw new ApplicationError("database_required", 503);
  await limitRate(request, env, `${realm.toLowerCase()}:${callerAddress(request)}`);

  const secret = bearerSecret(request) || null;
  try {
    const caller = await authenticateTokenCallerUseCase(secret, { ...ports, users: users.users });
    return { access: createRequestAccess(env, { ...caller.user, group: null }, tokenRestrictionOf(caller.token)) };
  } catch (error) {
    if (!(error instanceof ApplicationError)) throw error;
    if (secret) console.warn(`${realm} token refused: ${error.code}`);
    return {
      refused: {
        code: error.code,
        sent: secret !== null,
        wwwAuthenticate: `Bearer realm="ProjectFlare ${realm}"${secret ? `, error="invalid_token"` : ""}`,
      },
    };
  }
}
