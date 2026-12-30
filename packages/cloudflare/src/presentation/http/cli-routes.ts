import { runInstanceCommand } from "@projectflare/core/application/usecases/manage-instance";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { instanceStatePorts } from "../../infrastructure/adapters";
import type { Env } from "../../infrastructure/cloudflare/env";
import { type ApiRoute, matchApiRoute } from "./access-control";
import type { RouteHandler } from "./api-route";
import { refuseCrossSite, requireContentType } from "./request-guards";
import { jsonError } from "./responses";
import { withTokenAudit } from "./route-audit";
import { authenticateTokenRequest } from "./token-auth";

/** The prefix of the routes a command-line client calls with an API token (docs/api-cli.md). */
const cliPrefix = "/api/cli";

/**
 * What a token may call under /api/cli/: these REST routes and nothing else, each at `/api/cli/<rest>` for
 * `/api/<rest>`, answered by the same handler and access rule as the app's route. Anything else is 404. A route added
 * here is reachable without Cloudflare Access (the operator's Bypass for /api/cli/), so keep it to everyday work:
 * never members, invitations, tokens, settings, integrations, exports, the system or deleting.
 */
export const cliRoutes = [
  "GET /api/me",
  "GET /api/projects",
  "GET /api/projects/:projectId",
  "GET /api/projects/:projectId/statuses",
  "GET /api/projects/:projectId/tasks",
  "POST /api/projects/:projectId/tasks",
  "GET /api/tasks/:taskId",
  "GET /api/workspaces/:workspaceId/tasks/:key",
  "PATCH /api/tasks/:taskId",
  "GET /api/tasks/:taskId/comments",
  "POST /api/tasks/:taskId/comments",
  "GET /api/projects/:projectId/wiki",
  "GET /api/projects/:projectId/wiki/search",
  "GET /api/wiki/:pageId",
] as const satisfies readonly ApiRoute[];

/** `/api/cli/<rest>` as the REST path `/api/<rest>`; null for any other path. */
export function cliRestPath(path: string): string | null {
  if (path === cliPrefix) return "/api/";
  return path.startsWith(`${cliPrefix}/`) ? `/api/${path.slice(cliPrefix.length + 1)}` : null;
}

/** The allowed REST route a /api/cli/ request is for, or null (answered 404). */
export function matchCliRoute(method: string, path: string) {
  const restPath = cliRestPath(path);
  const matched = restPath === null ? null : matchApiRoute(method, restPath);
  return matched && (cliRoutes as readonly ApiRoute[]).includes(matched.route) ? matched : null;
}

/**
 * A request under /api/cli/. It is authenticated only by `Authorization: Bearer <API token>`, checked as /mcp checks
 * it (expiry, revocation, the user still a member); Cloudflare Access cookies and headers are never read here, so
 * the Access Bypass for /api/cli/ opens nothing else. The token's user then gets what the app's route gives, narrowed
 * by the token (reading only, its organization, its projects).
 */
export async function handleCliRequest(
  request: Request,
  env: Env,
  url: URL,
  handlers: Record<ApiRoute, RouteHandler>,
): Promise<Response> {
  // The checks in the order of every way in (docs/security.md "Order of the Checks"). Another site's change first,
  // before anything is counted or looked up.
  refuseCrossSite(request);
  // Tokens are kept in the database (503 without one). Rate limited before the token is looked up.
  const authenticated = await authenticateTokenRequest(request, env, "CLI");
  if ("refused" in authenticated) {
    // The same answer whatever check failed (unknown, expired, revoked, its user gone).
    const { sent, wwwAuthenticate } = authenticated.refused;
    const response = jsonError(sent ? "invalid_token" : "token_required", 401);
    response.headers.set("www-authenticate", wwwAuthenticate);
    return response;
  }
  const { access } = authenticated;

  const matched = matchCliRoute(request.method, url.pathname);
  if (!matched) throw new ApplicationError("not_found", 404);
  const { route } = matched;
  const reads = request.method === "GET";
  const operationId = crypto.randomUUID();
  const run = async () => {
    // A recording token only reports AI Activity, which no CLI route does (core's policy refuses it too).
    if (access.token?.purpose === "ai_activity") throw new ApplicationError("token_purpose", 403);
    // A read-only token never changes anything, whatever the route (core's policy refuses it too).
    if (!reads && access.token?.accessLevel !== "write") throw new ApplicationError("token_read_only", 403);
    await matched.check(access, matched.values);
    // Read-only instance: reads go on, changes are 503 instance_read_only (docs/limits.md).
    return runInstanceCommand(reads ? "read" : "write", instanceStatePorts(env), () => {
      requireContentType(request, url.pathname);
      return handlers[route]({ request, env, access, params: matched.params, url, operationId });
    });
  };
  // Every write is audited, refused or not, with the token that made it (route-audit.ts).
  return withTokenAudit({ request, env, access, route, params: matched.params, operationId }, run);
}
