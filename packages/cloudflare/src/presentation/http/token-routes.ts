import {
  createApiTokenUseCase,
  listApiTokensUseCase,
  revokeApiTokenUseCase,
} from "@projectflare/core/application/usecases/manage-api-tokens";
import { listAuditLogsUseCase } from "@projectflare/core/application/usecases/audit-log";
import {
  createApiTokenUseCasePorts,
  createAuditLogReaderRepository,
  createD1AuditLog,
} from "../../infrastructure/adapters";
import type { Env } from "../../infrastructure/cloudflare/env";
import { ApplicationError } from "@projectflare/core/domain/errors";
import type { RouteContext, RouteHandlers } from "./api-route";
import { json } from "./responses";
import { presentApiToken, presentApiTokens } from "../api-token-presenter";
import { presentAuditLogRecords } from "../audit-log-presenter";
import { readJsonObject } from "./request-body";
import { requireStored } from "./request-guards";
import { limitParam } from "./paging";

/** Only with Cloudflare Access, never with a token: a token caller is told the route does not exist. */
function signedInOnly({ access }: RouteContext) {
  if (access.token) throw new ApplicationError("not_found", 404);
}

/** API tokens are kept in the database: the demo has none (503). The token use cases refuse token callers themselves. */
const tokenPorts = ({ env }: Pick<RouteContext, "env">) => requireStored(createApiTokenUseCasePorts(env));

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
    const ports = tokenPorts(context);
    const input = { workspaceId: context.params.workspaceId, actor: context.access };
    return json(presentApiTokens(await listApiTokensUseCase(input, ports)));
  },
  "POST /api/workspaces/:workspaceId/api-tokens": async (context) => {
    const ports = tokenPorts(context);
    const { env, access, params } = context;
    const body = await readJsonObject<Record<string, unknown>>(context.request);
    const created = await createApiTokenUseCase({ ...body, workspaceId: params.workspaceId, actor: access }, ports);
    await auditTokenChange(env, {
      workspaceId: params.workspaceId,
      userId: access.user.id,
      action: "api_token.create",
      tokenId: created.apiToken.id,
      metadata: { accessLevel: created.apiToken.accessLevel, projectIds: created.apiToken.projectIds },
    });
    return json({ token: created.token, apiToken: presentApiToken(created.apiToken) }, 201);
  },
  "DELETE /api/api-tokens/:tokenId": async (context) => {
    const ports = tokenPorts(context);
    const { env, access, params } = context;
    const input = { tokenId: params.tokenId, actor: access };
    const revoked = await revokeApiTokenUseCase(input, ports);
    await auditTokenChange(env, {
      workspaceId: revoked.workspaceId,
      userId: access.user.id,
      action: "api_token.revoke",
      tokenId: revoked.id,
    });
    return json(presentApiToken(revoked));
  },
  "GET /api/workspaces/:workspaceId/audit-logs": async (context) => {
    signedInOnly(context);
    // The audit log is kept in the database: the demo has none (503).
    const auditLogs = requireStored(createAuditLogReaderRepository(context.env));
    const params = context.url.searchParams;
    return json(
      presentAuditLogRecords(
        await listAuditLogsUseCase(
          {
            workspaceId: context.params.workspaceId,
            source: params.get("source"),
            before: params.get("before"),
            limit: limitParam(context.url),
          },
          { auditLogs },
        ),
      ),
    );
  },
} satisfies RouteHandlers;
