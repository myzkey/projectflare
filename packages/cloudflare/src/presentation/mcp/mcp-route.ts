import { authenticateApiTokenUseCase } from "@projectflare/core/application/usecases/manage-api-tokens";
import { tokenRestrictionOf } from "@projectflare/core/domain/api-token";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { handleMcpMessage, projectFlareMcpTools, rpcError, rpcErrors } from "@projectflare/core/mcp-api";
import { createApiTokenUseCasePorts } from "../../infrastructure/database/repositories/api-token-repository";
import { createD1AuditLog } from "../../infrastructure/database/repositories/audit-log-repository";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { AccessUser } from "../../infrastructure/cloudflare/identity/access-user";
import { createRequestAccess } from "../http/access-control";
import { callerAddress, limitRate } from "../http/request-guards";
import { bodyCutOff } from "../http/request-limits";
import { auditRefusedWrite, executeMcpTool } from "./mcp-executor";
import { findUserById } from "../../infrastructure/database/repositories/lookups";
import { hasDatabase } from "../../infrastructure/database/database";
import { instanceStatePorts } from "../../infrastructure/database/repositories/instance-settings-repository";
import { instanceWritableUseCase } from "@projectflare/core/application/usecases/manage-instance";

const jsonHeaders = {
  "content-type": "application/json",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: body === null ? headers : { ...jsonHeaders, ...headers },
  });
}

/**
 * POST /mcp, the Remote MCP endpoint. It is reached without Cloudflare Access (an Access bypass for /mcp) and
 * authenticates every request with a ProjectFlare API token instead: `Authorization: Bearer pft_...`.
 */
export async function handleMcpRequest(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return reply(405, null, { allow: "POST" });

  // Browsers on other sites must not drive the endpoint (DNS rebinding and CSRF).
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return reply(403, rpcError(null, rpcErrors.invalidRequest, "Origin not allowed"));
  }
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return reply(415, rpcError(null, rpcErrors.invalidRequest, "Content-Type must be application/json"));
  }
  const accept = request.headers.get("accept");
  if (accept && !/application\/json|\*\/\*|text\/event-stream/i.test(accept)) {
    return reply(406, rpcError(null, rpcErrors.invalidRequest, "Accept must include application/json"));
  }
  if (!hasDatabase(env)) return reply(503, rpcError(null, rpcErrors.internal, "database_required"));

  try {
    // Before the token is looked up, so guessing tokens is limited too.
    await limitRate(request, env, `mcp:${callerAddress(request)}`);
  } catch (error) {
    if (!(error instanceof ApplicationError)) throw error;
    return reply(error.status, rpcError(null, rpcErrors.invalidRequest, error.code), { "retry-after": "60" });
  }

  const ports = createApiTokenUseCasePorts(env);
  let user: AccessUser;
  let restriction;
  try {
    const token = await authenticateApiTokenUseCase(bearer(request), ports);
    const found = await findUserById(env, token.user_id);
    if (!found) throw new ApplicationError("invalid_token", 401);
    user = { ...found, group: null };
    restriction = tokenRestrictionOf(token);
  } catch (error) {
    if (!(error instanceof ApplicationError)) throw error;
    const sent = Boolean(bearer(request));
    if (sent) console.warn(`MCP token refused: ${error.code}`);
    return reply(401, rpcError(null, -32001, error.code), {
      "www-authenticate": `Bearer realm="ProjectFlare MCP"${sent ? `, error="invalid_token"` : ""}`,
    });
  }

  let message: unknown;
  try {
    message = await request.json();
  } catch {
    const cut = bodyCutOff(request);
    if (cut) throw cut;
    return reply(400, rpcError(null, rpcErrors.parse, "Parse error"));
  }

  const access = createRequestAccess(env, user, restriction);
  const audit = createD1AuditLog(env);
  // Read-only (docs/limits.md): only the reading tools, whatever the token may do.
  const writable = restriction.accessLevel === "write" && (await instanceWritableUseCase(instanceStatePorts(env)));
  const tools = projectFlareMcpTools.filter((tool) => tool.access === "read" || writable);
  const toolCall = () => ({ env, access, audit, operationId: crypto.randomUUID() });
  const result = await handleMcpMessage(message, {
    protocolVersionHeader: request.headers.get("mcp-protocol-version"),
    serverVersion: env.APP_VERSION ?? "dev",
    tools,
    callTool: (tool, args) => executeMcpTool(tool, args, toolCall()),
    writeRefused: (tool, args, code, status) => auditRefusedWrite(toolCall(), tool, args, code, status),
  });
  return reply(result.status, result.body);
}

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization");
  return header?.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() || null : null;
}
