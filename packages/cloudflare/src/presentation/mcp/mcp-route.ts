import { ApplicationError } from "@projectflare/core/domain/errors";
import { handleMcpMessage, projectFlareMcpTools, rpcError, rpcErrors } from "@projectflare/core/mcp-api";
import { createD1AuditLog, instanceStatePorts } from "../../infrastructure/adapters";
import type { Env } from "../../infrastructure/cloudflare/env";
import { bodyCutOff } from "../http/request-limits";
import { authenticateTokenRequest } from "../http/token-auth";
import { auditRefusedWrite, executeMcpTool } from "./mcp-executor";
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

  // The checks in the order of every way in (docs/security.md "Order of the Checks").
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
  let authenticated: Awaited<ReturnType<typeof authenticateTokenRequest>>;
  try {
    // Tokens are kept in the database (503 without one). Rate limited before the token.
    authenticated = await authenticateTokenRequest(request, env, "MCP");
  } catch (error) {
    if (!(error instanceof ApplicationError)) throw error;
    if (error.code === "database_required") return reply(503, rpcError(null, rpcErrors.internal, error.code));
    return reply(error.status, rpcError(null, rpcErrors.invalidRequest, error.code), { "retry-after": "60" });
  }
  if ("refused" in authenticated) {
    const { code, wwwAuthenticate } = authenticated.refused;
    return reply(401, rpcError(null, -32001, code), { "www-authenticate": wwwAuthenticate });
  }
  const { access } = authenticated;

  let message: unknown;
  try {
    message = await request.json();
  } catch {
    const cut = bodyCutOff(request);
    if (cut) throw cut;
    return reply(400, rpcError(null, rpcErrors.parse, "Parse error"));
  }

  const audit = createD1AuditLog(env);
  // Read-only (docs/limits.md): only the reading tools, whatever the token may do.
  const writable = access.token?.accessLevel === "write" && (await instanceWritableUseCase(instanceStatePorts(env)));
  // A recording token lists and runs only the report tool, which nothing else may (docs/ai-activity.md).
  const recording = access.token?.purpose === "ai_activity";
  const tools = projectFlareMcpTools.filter((tool) =>
    recording ? tool.access === "report" && writable : tool.access === "read" || (tool.access === "write" && writable),
  );
  const withheldCode = (tool: { access: string }) =>
    tool.access === "report"
      ? recording
        ? "instance_read_only"
        : "ai_activity_token_required"
      : recording
        ? "token_purpose"
        : "token_read_only";
  const host = new URL(request.url).host;
  const toolCall = () => ({ env, access, audit, host, operationId: crypto.randomUUID() });
  const result = await handleMcpMessage(message, {
    protocolVersionHeader: request.headers.get("mcp-protocol-version"),
    serverVersion: env.APP_VERSION ?? "dev",
    tools,
    withheldCode,
    callTool: (tool, args) => executeMcpTool(tool, args, toolCall()),
    writeRefused: (tool, args, code) => auditRefusedWrite(toolCall(), tool, args, code),
  });
  return reply(result.status, result.body);
}
