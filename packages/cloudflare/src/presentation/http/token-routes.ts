import {
  createApiTokenUseCase,
  listApiTokensUseCase,
  revokeApiTokenUseCase,
} from "@projectflare/core/application/usecases/manage-api-tokens";
import { createApiTokenUseCasePorts } from "../../infrastructure/database/repositories/api-token-repository";
import { listAuditLogsUseCase } from "@projectflare/core/application/usecases/audit-log";
import {
  createAuditLogReaderRepository,
  createD1AuditLog,
} from "../../infrastructure/database/repositories/audit-log-repository";
import type { Env } from "../../infrastructure/cloudflare/env";
import { ApplicationError } from "@projectflare/core/domain/errors";
import type { RouteContext, RouteHandlers } from "./api-route";
import { json } from "./responses";
import { hasDatabase } from "../../infrastructure/database/database";
import { readJsonObject } from "./request-body";

/** Only with Cloudflare Access, never with a token: a token caller is told the route does not exist. */
function signedInWithDatabase({ env, access }: RouteContext) {
  if (access.token) throw new ApplicationError("not_found", 404);
  requireDatabase({ env });
}

/** The token use cases refuse token callers themselves. */
function requireDatabase({ env }: Pick<RouteContext, "env">) {
  if (!hasDatabase(env)) throw new ApplicationError("database_required", 503);
}

/** A change to an API token, for the organization's audit log. */
function auditTokenChange(
  env: Env,
  entry: { workspaceId: string; userId: string; action: string; tokenId: string; metadata?: Record<string, unknown> },
) {
  return createD1AuditLog(env).record({
    workspaceId: entry.workspaceId,
    actorUserId: entry.userId,
    actorType: "user",
    source: "ui",
    operationId: crypto.randomUUID(),
    action: entry.action,
    targetType: "api_token",
    targetId: entry.tokenId,
    outcome: "success",
    ...(entry.metadata ? { metadata: entry.metadata } : {}),
  });
}

/** API tokens (for Remote MCP) and the audit log. */
export const tokenRoutes = {
  "GET /api/workspaces/:workspaceId/api-tokens": async (context) => {
    requireDatabase(context);
    const input = { workspaceId: context.params.workspaceId, actor: context.access };
    return json(await listApiTokensUseCase(input, createApiTokenUseCasePorts(context.env)));
  },
  "POST /api/workspaces/:workspaceId/api-tokens": async (context) => {
    requireDatabase(context);
    const { env, access, params } = context;
    const body = await readJsonObject<Record<string, unknown>>(context.request);
    const created = await createApiTokenUseCase(
      { ...body, workspaceId: params.workspaceId, actor: access },
      createApiTokenUseCasePorts(env),
    );
    await auditTokenChange(env, {
      workspaceId: params.workspaceId,
      userId: access.user.id,
      action: "api_token.create",
      tokenId: created.apiToken.id,
      metadata: { accessLevel: created.apiToken.access_level, projectIds: created.apiToken.project_ids },
    });
    return json(created, 201);
  },
  "DELETE /api/api-tokens/:tokenId": async (context) => {
    requireDatabase(context);
    const { env, access, params } = context;
    const input = { tokenId: params.tokenId, actor: access };
    const revoked = await revokeApiTokenUseCase(input, createApiTokenUseCasePorts(env));
    await auditTokenChange(env, {
      workspaceId: revoked.workspace_id,
      userId: access.user.id,
      action: "api_token.revoke",
      tokenId: revoked.id,
    });
    return json(revoked);
  },
  "GET /api/workspaces/:workspaceId/audit-logs": async (context) => {
    signedInWithDatabase(context);
    const params = context.url.searchParams;
    return json(
      await listAuditLogsUseCase(
        {
          workspaceId: context.params.workspaceId,
          source: params.get("source"),
          before: params.get("before"),
          limit: params.get("limit"),
        },
        { auditLogs: createAuditLogReaderRepository(context.env) },
      ),
    );
  },
} satisfies RouteHandlers;
