import { authenticateTokenCallerUseCase } from "@projectflare/core/application/usecases/manage-api-tokens";
import { runInstanceCommand } from "@projectflare/core/application/usecases/manage-instance";
import { tokenRestrictionOf } from "@projectflare/core/domain/api-token";
import { ApplicationError } from "@projectflare/core/domain/errors";
import {
  createApiTokenUseCasePorts,
  createD1AuditLog,
  createUserUseCasePorts,
  instanceStatePorts,
} from "../../infrastructure/adapters";
import { asCallerError } from "../../infrastructure/database/constraint-errors";
import type { Env } from "../../infrastructure/cloudflare/env";
import { type ApiRoute, createRequestAccess, matchApiRoute, type RequestAccess } from "./access-control";
import type { RouteHandler } from "./api-route";
import { callerAddress, limitRate, refuseCrossSite, requireContentType } from "./request-guards";
import { jsonError } from "./responses";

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
  "PATCH /api/tasks/:taskId",
  "GET /api/tasks/:taskId/comments",
  "POST /api/tasks/:taskId/comments",
  "GET /api/projects/:projectId/wiki",
  "GET /api/wiki/:pageId",
] as const satisfies readonly ApiRoute[];

type CliRoute = (typeof cliRoutes)[number];

/** How each write is named in the audit log: as the MCP tool that makes the same change, with source "cli". */
const cliWrites: Partial<Record<CliRoute, { action: string; targetType: string; target?: string }>> = {
  "POST /api/projects/:projectId/tasks": { action: "tasks.create", targetType: "task" },
  "PATCH /api/tasks/:taskId": { action: "tasks.update", targetType: "task", target: "taskId" },
  "POST /api/tasks/:taskId/comments": { action: "comments.create", targetType: "task", target: "taskId" },
};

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
  // Tokens are kept in the database: the demo (no database) has none.
  const ports = createApiTokenUseCasePorts(env);
  const users = createUserUseCasePorts(env);
  if (!ports || !users) throw new ApplicationError("database_required", 503);
  // Before the token is looked up, so guessing tokens is limited too (as at /mcp).
  await limitRate(request, env, `cli:${callerAddress(request)}`);

  const secret = bearer(request);
  let access: RequestAccess;
  try {
    const caller = await authenticateTokenCallerUseCase(secret, { ...ports, users: users.users });
    access = createRequestAccess(env, { ...caller.user, group: null }, tokenRestrictionOf(caller.token));
  } catch (error) {
    if (!(error instanceof ApplicationError)) throw error;
    // Which check failed (unknown, expired, revoked, its user gone) is only in the log, never the token itself.
    if (secret) console.warn(`CLI token refused: ${error.code}`);
    const response = jsonError(secret ? "invalid_token" : "token_required", 401);
    response.headers.set(
      "www-authenticate",
      `Bearer realm="ProjectFlare CLI"${secret ? `, error="invalid_token"` : ""}`,
    );
    return response;
  }

  const matched = matchCliRoute(request.method, url.pathname);
  if (!matched) throw new ApplicationError("not_found", 404);
  const route = matched.route as CliRoute;
  const reads = request.method === "GET";
  const operationId = crypto.randomUUID();
  const run = async () => {
    refuseCrossSite(request);
    // A read-only token never changes anything, whatever the route (core's policy refuses it too).
    if (!reads && access.token?.accessLevel !== "write") throw new ApplicationError("token_read_only", 403);
    await matched.check(access, matched.values);
    // Read-only instance: reads go on, changes are 503 instance_read_only (docs/limits.md).
    return runInstanceCommand(reads ? "read" : "write", instanceStatePorts(env), () => {
      requireContentType(request, url.pathname);
      return handlers[route]({ request, env, access, params: matched.params, url, operationId });
    });
  };
  const write = cliWrites[route];
  if (!write) return run();

  // Every write is audited, refused or not, with the token that made it (as MCP writes are).
  const fields = await bodyFields(request);
  const record = (outcome: "success" | "failure", result: Record<string, unknown>, error?: string) =>
    createD1AuditLog(env).record({
      workspaceId: access.token?.workspaceId ?? null,
      projectId: short(matched.params.projectId),
      actorUserId: access.user.id,
      actorType: "token",
      tokenId: access.token?.tokenId ?? null,
      source: "cli",
      operationId,
      action: write.action,
      targetType: write.targetType,
      targetId: short(write.target ? matched.params[write.target] : result.id),
      outcome,
      metadata: { fields, ...(error ? { error: short(error) } : {}) },
    });
  try {
    const response = await run();
    const result = await jsonOf(response);
    await record(response.ok ? "success" : "failure", result, response.ok ? undefined : String(result.error));
    return response;
  } catch (caught) {
    const error = asCallerError(caught);
    await record("failure", {}, error instanceof ApplicationError ? error.code : "internal_error");
    throw error;
  }
}

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization");
  return header?.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() || null : null;
}

const short = (value: unknown) => (typeof value === "string" && value ? value.slice(0, 200) : null);

/** The names of the body's fields, never their values: only plain names, at most 50 of them. */
async function bodyFields(request: Request): Promise<string[]> {
  const body = await jsonOf(request);
  return Object.keys(body)
    .filter((key) => /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(key))
    .slice(0, 50);
}

async function jsonOf(message: Request | Response): Promise<Record<string, unknown>> {
  const value: unknown = await message
    .clone()
    .json()
    .catch(() => null);
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
