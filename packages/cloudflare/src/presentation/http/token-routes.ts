import {
  createApiTokenUseCase,
  listApiTokensUseCase,
  revokeApiTokenUseCase,
} from "../../../../core/src/application/usecases/manage-api-tokens";
import { createApiTokenUseCasePorts } from "../../infrastructure/database/repositories/api-token-repository";
import { createD1AuditLog } from "../../infrastructure/database/repositories/audit-log-repository";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { RequestAccess } from "./access-control";
import { json, jsonError } from "./responses";
import { listAuditLogs } from "../../infrastructure/database/repositories/lookups";
import { hasDatabase } from "../../infrastructure/database/database";

/** API tokens (for Remote MCP) and the audit log. Only reachable with Cloudflare Access, never with a token. */
export async function routeTokens(request: Request, env: Env, path: string, access: RequestAccess) {
  if (access.token) return null;
  if (!hasDatabase(env) && /api-tokens|audit-logs/.test(path)) return jsonError("database_required", 503);
  const ports = createApiTokenUseCasePorts(env);
  const audit = createD1AuditLog(env);

  const list = path.match(/^\/api\/workspaces\/([^/]+)\/api-tokens$/);
  if (list) {
    const workspaceId = decodeURIComponent(list[1] as string);
    if (request.method === "GET") {
      return json(await listApiTokensUseCase({ workspaceId, userId: access.user.id }, ports));
    }
    if (request.method === "POST") {
      const body = await request.json<Record<string, unknown>>();
      const created = await createApiTokenUseCase({ ...body, workspaceId, userId: access.user.id }, ports);
      await audit.record({
        workspaceId,
        actorUserId: access.user.id,
        actorType: "user",
        source: "ui",
        operationId: crypto.randomUUID(),
        action: "api_token.create",
        targetType: "api_token",
        targetId: created.apiToken.id,
        outcome: "success",
        metadata: { accessLevel: created.apiToken.access_level, projectIds: created.apiToken.project_ids },
      });
      return json(created, 201);
    }
  }

  const one = path.match(/^\/api\/api-tokens\/([^/]+)$/);
  if (one && request.method === "DELETE") {
    const revoked = await revokeApiTokenUseCase(
      { tokenId: decodeURIComponent(one[1] as string), userId: access.user.id },
      ports,
    );
    await audit.record({
      workspaceId: revoked.workspace_id,
      actorUserId: access.user.id,
      actorType: "user",
      source: "ui",
      operationId: crypto.randomUUID(),
      action: "api_token.revoke",
      targetType: "api_token",
      targetId: revoked.id,
      outcome: "success",
    });
    return json(revoked);
  }

  const logs = path.match(/^\/api\/workspaces\/([^/]+)\/audit-logs$/);
  if (logs && request.method === "GET" && hasDatabase(env)) {
    const params = new URL(request.url).searchParams;
    const limit = Math.min(Math.max(Number(params.get("limit") ?? 50) || 50, 1), 200);
    const results = await listAuditLogs(env, {
      workspaceId: decodeURIComponent(logs[1] as string),
      source: params.get("source"),
      before: params.get("before"),
      limit,
    });
    return json(results);
  }
  return null;
}
