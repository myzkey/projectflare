import { runInstanceCommand } from "@projectflare/core/application/usecases/manage-instance";
import { ApplicationError } from "@projectflare/core/domain/errors";
import type { InstanceOperation } from "@projectflare/core/domain/instance";
import { instanceStatePorts, requireDatabase } from "../../infrastructure/adapters";
import { type Env, isDevelopmentMode, isManagedMode, type QueuedMessage } from "../../infrastructure/cloudflare/env";
import { getOrCreateAccessUser } from "../../infrastructure/cloudflare/identity/access-user";
import {
  hasProvisioningSecret,
  linkIdentity,
  provisionInstance,
  requireManagedReady,
} from "../../infrastructure/cloudflare/identity/managed-user";
import { constraintError } from "../../infrastructure/database/constraint-errors";
import { withDatabase } from "../../infrastructure/database/database";
import { handleMcpRequest } from "../mcp/mcp-route";
import { missingAssetsPage } from "../ui/missing-assets";
import { type ApiRoute, createRequestAccess, decodePathPart, matchApiRoute } from "./access-control";
import type { RouteHandler } from "./api-route";
import { announcementRoutes } from "./announcement-routes";
import { attachmentRoutes } from "./attachment-routes";
import { customEmojiRoutes } from "./custom-emoji-routes";
import { aiActivityRoutes } from "./ai-activity-routes";
import { backupRoute, isBackupPath } from "./backup-routes";
import { cliRestPath, handleCliRequest } from "./cli-routes";
import { diagnostics } from "./diagnostics";
import { healthResponse, livenessResponse, readinessResponse } from "./health";
import { historyRoutes } from "./history-routes";
import { importRoutes } from "./import-routes";
import { inboxRoutes } from "./inbox-routes";
import { controlPlaneInstanceRoute, instanceRoutes } from "./instance-routes";
import { integrationRoutes } from "./integration-routes";
import { memberRoutes } from "./member-routes";
import { onboardingRoutes } from "./onboarding-routes";
import { projectRoutes } from "./project-routes";
import { handleQueue } from "./queue-consumer";
import { recurrenceRoutes } from "./recurrence-routes";
import { callerAddress, limitRate, refuseCrossSite, requireContentType } from "./request-guards";
import { bodyCutOff, maxBodyBytes, withLimitedBody } from "./request-limits";
import { htmlResponse, json, jsonError } from "./responses";
import { withAudit } from "./route-audit";
import { runScheduledWork } from "./scheduled-work";
import { systemUpdateRoutes } from "./system-update-routes";
import { taskRoutes } from "./task-routes";
import { tokenRoutes } from "./token-routes";
import { handleGenericWebhook, handleGitHubWebhook } from "./webhook-intake";
import { wikiRoutes } from "./wiki-routes";

export default {
  /** Each entry point gets its own database connection (for Postgres), closed when it is done. */
  fetch(request: Request, env: Env): Promise<Response> {
    return withDatabase(env, (scoped) => handleFetch(request, scoped));
  },

  queue(batch: MessageBatch<QueuedMessage>, env: Env): Promise<void> {
    return withDatabase(env, (scoped) => handleQueue(batch, scoped));
  },

  /** Cron (wrangler.toml [triggers], hourly): background work, each step bounded (scheduled-work.ts). */
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(withDatabase(env, runScheduledWork));
  },
};

/**
 * Every API answer says which request it was (`x-request-id`: Cloudflare's ray id, or a new id), so a failure the
 * caller reports can be found in the log, where errors are written as one JSON line with that id.
 */
async function handleFetch(incoming: Request, env: Env): Promise<Response> {
  const requestId = incoming.headers.get("cf-ray") ?? crypto.randomUUID();
  const path = new URL(incoming.url).pathname;
  const response = await respond(incoming, env, requestId);
  if (path !== "/mcp" && !path.startsWith("/api/")) return response;
  try {
    response.headers.set("x-request-id", requestId);
    return response;
  } catch {
    // A response with fixed headers (fetched from elsewhere): answered as it is.
    return response;
  }
}

async function respond(incoming: Request, env: Env, requestId: string): Promise<Response> {
  const url = new URL(incoming.url);
  const path = url.pathname;

  let request = incoming;
  try {
    request = await withLimitedBody(incoming, maxBodyBytes(path));
    // Backups and restores, with the provisioning secret (docs/backup.md): a restore runs before provisioning.
    if (isBackupPath(path)) return await backupRoute(request, env, url);
    // A managed instance answers nothing but its health and provisioning until it is set up and provisioned.
    if (isManagedMode(env) && (path === "/mcp" || path.startsWith("/api/"))) {
      // The control plane's endpoints, with a secret of their own (docs/adr/0001-managed-mode-authentication.md).
      if (request.method === "POST" && (path === "/api/system/provision" || path === "/api/system/identities")) {
        await limitRate(request, env, `system:${callerAddress(request)}`);
        return json(
          path.endsWith("/provision") ? await provisionInstance(request, env) : await linkIdentity(request, env),
        );
      }
      // The control plane reads diagnostics and sets limits and the state with its secret, before anyone signs in.
      const controlPlane = ["/api/system/diagnostics", "/api/system/limits", "/api/system/state"].includes(path);
      if (controlPlane && (await hasProvisioningSecret(request, env))) {
        if (request.method === "GET" && path === "/api/system/diagnostics") return json(await diagnostics(env));
        const answer = await controlPlaneInstanceRoute(request, env, path);
        if (answer) return answer;
      } else if (controlPlane) {
        // As at the backup endpoints (backup-routes.ts): guessing the secret here is limited too.
        await limitRate(request, env, `system:${callerAddress(request)}`);
      }
      if (path !== "/api/health" && !path.startsWith("/api/health/")) await requireManagedReady(env);
    }
    // Awaited, so an unexpected error is answered below like any other.
    if (path === "/mcp") return await handleMcpRequest(request, env);
    if (!path.startsWith("/api/")) {
      if (env.ASSETS) return env.ASSETS.fetch(request);
      // Without the built app (ASSETS), the page says how to build it.
      if (path === "/") return htmlResponse(missingAssetsPage(), 503);
    }
    if (path === "/api/health") return healthResponse(env);
    if (path === "/api/health/live") return livenessResponse();
    if (path === "/api/health/ready") return await readinessResponse(env);
    // Routes that do not use the signed-in user: they check a signature or token of their own.
    if (request.method === "POST" && path === "/api/github/webhook") {
      await limitRate(request, env, `github:${callerAddress(request)}`);
      // Without a secret the integration is off: refused before the body or the database is read.
      if (!env.GITHUB_WEBHOOK_SECRET && !isDevelopmentMode(env)) {
        return jsonError("github_webhook_secret_not_configured", 503);
      }
      requireDatabase(env);
      // Read-only: refused with 503, so the sender delivers it again later (docs/limits.md).
      return json(
        await runInstanceCommand("write", instanceStatePorts(env), () => handleGitHubWebhook(request, env)),
        202,
      );
    }
    // An organization's own URL: signed with its own secret, it reaches only its repositories.
    const githubOrganization = request.method === "POST" ? path.match(/^\/api\/webhooks\/github\/([^/]+)$/) : null;
    if (githubOrganization) {
      await limitRate(request, env, `github:${callerAddress(request)}`);
      if (!env.GITHUB_WEBHOOK_SECRET && !isDevelopmentMode(env)) {
        return jsonError("github_webhook_secret_not_configured", 503);
      }
      requireDatabase(env);
      return json(
        await runInstanceCommand("write", instanceStatePorts(env), () =>
          handleGitHubWebhook(request, env, decodePathPart(githubOrganization[1] as string)),
        ),
        202,
      );
    }
    const generic = request.method === "POST" ? path.match(/^\/api\/webhooks\/generic\/([^/]+)$/) : null;
    if (generic) {
      await limitRate(request, env, `webhook:${callerAddress(request)}`);
      requireDatabase(env);
      return json(
        await runInstanceCommand("write", instanceStatePorts(env), () =>
          handleGenericWebhook(request, env, decodePathPart(generic[1] as string)),
        ),
        202,
      );
    }

    // A command-line client with an API token: never Cloudflare Access (cli-routes.ts, docs/api-cli.md).
    if (cliRestPath(path) !== null) return await handleCliRequest(request, env, url, apiHandlers);

    // The checks in the order of every way in (docs/security.md "Order of the Checks").
    refuseCrossSite(request);
    const user = await getOrCreateAccessUser(request, env);
    await limitRate(request, env, `user:${user.id}`);
    const access = createRequestAccess(env, user);
    const matched = matchApiRoute(request.method, path);
    if (!matched) throw new ApplicationError("not_found", 404);
    const { route, params } = matched;
    return await withAudit({ request, env, access, route, params }, async () => {
      await matched.check(access, matched.values);
      // Read-only: core decides which operations go on (reads, exports, switching the state back).
      return runInstanceCommand(instanceOperationOf(request.method, route), instanceStatePorts(env), () => {
        requireContentType(request, path);
        return apiHandlers[route]({ request, env, access, params, url });
      });
    });
  } catch (caught) {
    // A chunked body past its limit, whatever error its reader made of it.
    const cut = bodyCutOff(request);
    if (cut) return jsonError(cut.code, cut.status, cut.details);
    if (caught instanceof ApplicationError) return jsonError(caught.code, caught.status, caught.details);
    // A write the database refused (a unique key, a foreign key): a 409/400, never a 500. Logged without the SQL or
    // values, as a refusal the domain should have made itself (constraint-errors.ts).
    const refused = constraintError(caught);
    if (refused) {
      console.warn(JSON.stringify({ event: "database_refused", requestId, error: refused.code, ...refused.details }));
      return jsonError(refused.code, refused.status, refused.details);
    }
    // The details stay in the log (they can describe the database); the answer gives an id to find them by. The
    // JSON line holds no URL query, body or header: only what finds the failure.
    console.error(
      JSON.stringify({
        event: "request_failed",
        requestId,
        method: incoming.method,
        route:
          matchApiRoute(incoming.method, cliRestPath(path) ?? path)?.route ??
          (path.startsWith("/api/") ? "unknown" : path),
        status: 500,
        error: caught instanceof Error ? caught.name : typeof caught,
      }),
    );
    console.error(`request ${requestId} failed`, caught);
    return json({ error: "internal_error", requestId }, 500);
  }
}

/**
 * What a route asks of the instance, for its read-only state: GET and HEAD read; other routes change something,
 * named here when core lets a read-only instance take them (domain/instance.ts changesAllowedWhileReadOnly).
 */
const namedOperations: Partial<Record<ApiRoute, InstanceOperation>> = {
  "PUT /api/system/state": "instance.set_state",
  "POST /api/projects/:projectId/export": "project.export",
};

function instanceOperationOf(method: string, route: ApiRoute): InstanceOperation {
  if (method === "GET" || method === "HEAD") return "read";
  return namedOperations[route] ?? "write";
}

/** The handler of every route in the access table: the compiler checks that none is missing. */
export const apiHandlers = {
  ...projectRoutes,
  ...taskRoutes,
  ...wikiRoutes,
  ...attachmentRoutes,
  ...customEmojiRoutes,
  ...aiActivityRoutes,
  ...integrationRoutes,
  ...memberRoutes,
  ...tokenRoutes,
  ...historyRoutes,
  ...inboxRoutes,
  ...systemUpdateRoutes,
  ...onboardingRoutes,
  ...announcementRoutes,
  ...recurrenceRoutes,
  ...importRoutes,
  ...instanceRoutes,
} satisfies Record<ApiRoute, RouteHandler>;
