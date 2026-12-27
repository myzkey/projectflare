import { handleGenericWebhookUseCase } from "@projectflare/core/application/usecases/handle-generic-webhook";
import {
  getAttachmentContentUseCase,
  listAttachmentsUseCase,
  uploadAttachmentUseCase,
} from "@projectflare/core/application/usecases/manage-attachments";
import {
  createGitHubRepositoryUseCase,
  deleteGitHubRepositoryUseCase,
  getGitHubWebhookUseCase,
  listGitHubRepositoriesUseCase,
  rotateGitHubWebhookSecretUseCase,
} from "@projectflare/core/application/usecases/manage-github-repositories";
import {
  createNotificationChannelUseCase,
  deleteNotificationChannelUseCase,
  listNotificationChannelsUseCase,
  listNotificationsUseCase,
} from "@projectflare/core/application/usecases/manage-notifications";
import {
  installPluginUseCase,
  invokePluginRouteUseCase,
  listInstalledPluginsUseCase,
  listPluginCatalogUseCase,
  setPluginEnabledUseCase,
} from "@projectflare/core/application/usecases/manage-plugins";
import { updateProfileUseCase } from "@projectflare/core/application/usecases/manage-profile";
import {
  createProjectUseCase,
  createWorkspaceUseCase,
  listWorkspacesUseCase,
  updateProjectUseCase,
} from "@projectflare/core/application/usecases/manage-projects";
import {
  createTaskStatusUseCase,
  listTaskStatusesUseCase,
  updateTaskStatusUseCase,
} from "@projectflare/core/application/usecases/manage-tasks";
import {
  createWebhookEndpointUseCase,
  deleteWebhookEndpointUseCase,
  listWebhookEndpointsUseCase,
} from "@projectflare/core/application/usecases/manage-webhook-endpoints";
import { processGitHubWebhookUseCase } from "@projectflare/core/application/usecases/process-github-webhook";
import { attachmentEtag, attachmentHeaders, type AttachmentOwnerType } from "@projectflare/core/domain/attachment";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { constraintError } from "../../infrastructure/database/constraint-errors";
import { type GitHubWebhookPayload, repositoryFullNameFromPayload } from "@projectflare/core/domain/github";
import type { NotificationChannel } from "@projectflare/core/domain/notification";
import type { PluginCapability } from "@projectflare/core/domain/plugin";
import type { Project, Workspace } from "@projectflare/core/domain/project";
import { verifyGitHubSignature } from "@projectflare/core/domain/security";
import { webhookEventRetentionDays } from "@projectflare/core/domain/webhook";
import type { GitHubQueueMessage, ProjectFlareQueueMessage } from "@projectflare/core/ports/queue";
import {
  deleteOldAutomationBudgets,
  evaluateAutomations,
  resumeStalledAutomations,
  runOverdueAutomations,
} from "../automation/automation-runner";
import { runDueRecurrences, runRecurrence } from "../automation/recurrence-runner";
import { recurrenceRoutes } from "./recurrence-routes";
import { importRoutes } from "./import-routes";
import { backupRoute, isBackupPath } from "./backup-routes";
import { controlPlaneInstanceRoute, instanceRoutes } from "./instance-routes";
import {
  instanceSettings,
  requireWritable,
} from "../../infrastructure/database/repositories/instance-settings-repository";
import { historyRoutes } from "./history-routes";
import { inboxRoutes } from "./inbox-routes";
import { createAttachmentUseCasePorts } from "../../infrastructure/database/repositories/attachment-repository";
import { createGenericWebhookPorts } from "../../infrastructure/database/repositories/generic-webhook-adapter";
import {
  createGitHubRepositoryUseCasePorts,
  findGitHubWebhookTarget,
  findProjectIdForGitHubRepository,
} from "../../infrastructure/database/repositories/github-repository";
import { createGitHubSyncPorts } from "../../infrastructure/database/repositories/github-sync-adapter";
import { createNotificationUseCasePorts } from "../../infrastructure/database/repositories/notification-repository";
import { createProjectUseCasePorts } from "../../infrastructure/database/repositories/project-repository";
import { createQueueFailureRepository } from "../../infrastructure/database/repositories/queue-failure-repository";
import {
  createWebhookEventRepository,
  finishedWebhookStatuses,
  queueSendFailed,
} from "../../infrastructure/database/repositories/webhook-event-repository";
import { processOutbox, redeliverOutbox } from "../automation/task-flow";
import { createTaskUseCasePorts } from "../../infrastructure/database/repositories/task-repository";
import { createUserUseCasePorts } from "../../infrastructure/database/repositories/user-repository";
import { createWebhookEndpointUseCasePorts } from "../../infrastructure/database/repositories/webhook-endpoint-repository";
import { type Env, isDevelopmentMode, isManagedMode } from "../../infrastructure/cloudflare/env";
import { type AccessUser, getOrCreateAccessUser } from "../../infrastructure/cloudflare/identity/access-user";
import {
  hasProvisioningSecret,
  linkIdentity,
  provisionInstance,
  requireManagedReady,
} from "../../infrastructure/cloudflare/identity/managed-user";
import { missingAssetsPage } from "../ui/missing-assets";
import {
  type ApiRoute,
  createRequestAccess,
  decodePathPart,
  matchApiRoute,
  type RequestAccess,
} from "./access-control";
import { callerAddress, limitRate, refuseCrossSite, requireContentType } from "./request-guards";
import type { RouteHandler, RouteHandlers } from "./api-route";
import { demoGitHubRepositories, demoWebhookEndpoints, demoWorkspaces } from "./demo-data";
import {
  createPluginPorts,
  createTask,
  createTaskComment,
  createTaskDependency,
  createWikiPage,
  getProject,
  getWikiPage,
  getWikiRevision,
  listProjectDependencies,
  listProjects,
  listTaskComments,
  listTaskTimeline,
  projectExportManifest,
  listMilestones,
  createMilestone,
  updateMilestone,
  deleteMilestone,
  listTaskCategories,
  createTaskCategory,
  updateTaskCategory,
  deleteTaskCategory,
  listTaskTemplates,
  createTaskTemplate,
  updateTaskTemplate,
  deleteTaskTemplate,
  reorderTaskTemplates,
  listSavedViews,
  createSavedView,
  updateSavedView,
  deleteSavedView,
  reorderSavedViews,
  projectExportRows,
  updateTaskComment,
  listTaskDependencies,
  listTasks,
  getTask,
  listWorkspaceTasks,
  projectTaskFigures,
  listWikiPages,
  listWikiPageSummaries,
  listWikiRevisions,
  notifyProject,
  restoreWikiRevision,
  updateTask,
  updateTasks,
  updateWikiPage,
  moveWikiPage,
} from "../actions";
import { handleMcpRequest } from "../mcp/mcp-route";
import { healthResponse, livenessResponse, readinessResponse } from "./health";
import { diagnostics } from "./diagnostics";
import { memberRoutes } from "./member-routes";
import { tokenRoutes } from "./token-routes";
import { onboardingRoutes } from "./onboarding-routes";
import { announcementRoutes } from "./announcement-routes";
import { systemUpdateRoutes } from "./system-update-routes";
import { htmlResponse, json, jsonError } from "./responses";
import { listGitHubEvents } from "../../infrastructure/database/repositories/lookups";
import { withAudit } from "./route-audit";
import { bodyCutOff, maxBodyBytes, withLimitedBody } from "./request-limits";
import { hasDatabase, withDatabase } from "../../infrastructure/database/database";
import { readJsonObject, readOptionalJsonObject } from "./request-body";

export default {
  /** Each entry point gets its own database connection (for Postgres), closed when it is done. */
  fetch(request: Request, env: Env): Promise<Response> {
    return withDatabase(env, (scoped) => handleFetch(request, scoped));
  },

  queue(batch: MessageBatch<ProjectFlareQueueMessage>, env: Env): Promise<void> {
    return withDatabase(env, (scoped) => handleQueue(batch, scoped));
  },

  /**
   * Cron (wrangler.toml [triggers], hourly): undelivered work and cleanup, the recurring tasks that are due, then
   * automation runs whose worker stopped and rules on overdue tasks. Each step is bounded and its failure is only
   * logged, so one step cannot stop the ones after it (docs/limits.md, "Scheduled work").
   */
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      withDatabase(env, async (scoped) => {
        // Read-only: no background work changes anything; it is all picked up again after (docs/limits.md).
        if ((await instanceSettings(scoped)).state === "read_only") return;
        // The work of task changes that could not be sent (or done, without a queue) when they were saved.
        await redeliverOutbox(scoped).catch((error: unknown) => console.error(error));
        await resendUnsentGitHubEvents(scoped).catch((error: unknown) => console.error(error));
        // Webhook events: finished ones kept 30 days (a repeat within them is recognized), failed or stale ones 7.
        const day = 24 * 60 * 60 * 1000;
        await createWebhookEventRepository(scoped)
          .purge({
            finishedBefore: new Date(Date.now() - webhookEventRetentionDays.finished * day),
            unfinishedBefore: new Date(Date.now() - webhookEventRetentionDays.unfinished * day),
          })
          .catch((error: unknown) => console.error(error));
        await deleteOldAutomationBudgets(scoped).catch((error: unknown) => console.error(error));
        // Before the automation steps, which may wait on webhooks when there is no queue to send them to.
        await runDueRecurrences(scoped).catch((error: unknown) => console.error(error));
        await resumeStalledAutomations(scoped).catch((error: unknown) => console.error(error));
        await runOverdueAutomations(scoped).catch((error: unknown) => console.error(error));
      }),
    );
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
      // Read-only: refused with 503, so the sender delivers it again later (docs/limits.md).
      await requireWritable(env);
      return json(await handleGitHubWebhook(request, env), 202);
    }
    // An organization's own URL: signed with its own secret, it reaches only its repositories.
    const githubOrganization = request.method === "POST" ? path.match(/^\/api\/webhooks\/github\/([^/]+)$/) : null;
    if (githubOrganization) {
      await limitRate(request, env, `github:${callerAddress(request)}`);
      if (!env.GITHUB_WEBHOOK_SECRET && !isDevelopmentMode(env)) {
        return jsonError("github_webhook_secret_not_configured", 503);
      }
      await requireWritable(env);
      return json(await handleGitHubWebhook(request, env, decodePathPart(githubOrganization[1] as string)), 202);
    }
    const generic = request.method === "POST" ? path.match(/^\/api\/webhooks\/generic\/([^/]+)$/) : null;
    if (generic) {
      await limitRate(request, env, `webhook:${callerAddress(request)}`);
      await requireWritable(env);
      return json(await handleGenericWebhook(request, env, decodePathPart(generic[1] as string)), 202);
    }

    refuseCrossSite(request);
    const user = await getOrCreateAccessUser(request, env);
    await limitRate(request, env, `user:${user.id}`);
    requireDatabaseWhenDeployed(env);
    const access = createRequestAccess(env, user);
    const matched = matchApiRoute(request.method, path);
    if (!matched) throw new ApplicationError("not_found", 404);
    const { route, params } = matched;
    return await withAudit({ request, env, access, route, params }, async () => {
      await matched.check(access, matched.values);
      // Read-only: reads (exports included) go on; changes wait, except switching the state back.
      if (!["GET", "HEAD"].includes(request.method) && !readsOnly.has(route)) await requireWritable(env);
      requireContentType(request, path);
      return apiHandlers[route]({ request, env, access, params, url });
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
        route: matchApiRoute(incoming.method, path)?.route ?? (path.startsWith("/api/") ? "unknown" : path),
        status: 500,
        error: caught instanceof Error ? caught.name : typeof caught,
      }),
    );
    console.error(`request ${requestId} failed`, caught);
    return json({ error: "internal_error", requestId }, 500);
  }
}

/** Not GET, but allowed while read-only: switching the state back, and starting an export (a POST for its audit entry). */
const readsOnly = new Set<ApiRoute>(["PUT /api/system/state", "POST /api/projects/:projectId/export"]);

/** A deployed Worker without its database (a lost binding) is broken, not a demo: it would drop what is saved. */
function requireDatabaseWhenDeployed(env: Env) {
  if (!hasDatabase(env) && !isDevelopmentMode(env)) throw new ApplicationError("database_required", 503);
}

/** Organizations, projects, tasks, wiki pages, attachments, notifications, plugins and GitHub. */
export const coreRoutes = {
  "GET /api/me": async ({ env, access }) => json(await getMe(env, access)),
  "PATCH /api/me": async ({ request, env, access }) => {
    await updateMe(request, env, access);
    return json(await getMe(env, access));
  },
  "GET /api/plugins/catalog": async ({ env }) => json(await listPluginCatalogUseCase(createPluginPorts(env))),
  "GET /api/workspaces": async ({ env, access }) => json(await listWorkspaces(env, access)),
  "POST /api/workspaces": async ({ request, env, access }) =>
    json(await createWorkspace(request, env, access.user), 201),
  "GET /api/workspaces/:workspaceId/plugins": async ({ env, params }) =>
    json(await listInstalledPluginsUseCase(params.workspaceId, createPluginPorts(env))),
  "POST /api/workspaces/:workspaceId/plugins": async ({ request, env, params }) =>
    json(await installPlugin(request, env, params.workspaceId), 201),
  "PATCH /api/workspaces/:workspaceId/plugins/:pluginId": async ({ request, env, params }) =>
    json(await setPluginEnabled(request, env, params.workspaceId, params.pluginId)),
  "GET /api/workspaces/:workspaceId/plugins/:pluginId/routes/:routeName": async ({ request, env, params }) =>
    json(await invokePluginRoute(request, env, params.workspaceId, params.pluginId, params.routeName)),
  "POST /api/workspaces/:workspaceId/plugins/:pluginId/routes/:routeName": async ({ request, env, params }) =>
    json(await invokePluginRoute(request, env, params.workspaceId, params.pluginId, params.routeName)),
  "GET /api/workspaces/:workspaceId/projects": async ({ env, access, params }) =>
    json(await listProjects(env, access, params.workspaceId)),
  "POST /api/workspaces/:workspaceId/projects": async ({ request, env, access, params }) =>
    json(await createProject(request, env, access.user, params.workspaceId), 201),
  "GET /api/workspaces/:workspaceId/tasks": async ({ request, env, access, params }) =>
    json(await listWorkspaceTasks(request, env, access, params.workspaceId)),
  "GET /api/workspaces/:workspaceId/task-figures": async ({ request, env, access, params }) =>
    json(await projectTaskFigures(request, env, access, params.workspaceId)),
  "GET /api/workspaces/:workspaceId/github/repositories": async ({ env, access, params }) =>
    json(await listGitHubRepositories(env, access, params.workspaceId)),
  "POST /api/workspaces/:workspaceId/github/repositories": async ({ request, env, params }) =>
    json(await createGitHubRepository(request, env, params.workspaceId), 201),
  "DELETE /api/workspaces/:workspaceId/github/repositories/:repositoryId": async ({ env, params }) => {
    await deleteGitHubRepositoryUseCase(
      { workspaceId: params.workspaceId, repositoryId: params.repositoryId },
      createGitHubRepositoryUseCasePorts(env),
    );
    return json({ deleted: true });
  },
  "GET /api/projects": async ({ env, access }) => json(await listProjects(env, access)),
  "GET /api/projects/:projectId": async ({ env, access, params }) =>
    json(await getProject(env, access, params.projectId)),
  "PATCH /api/projects/:projectId": async ({ request, env, params }) =>
    json(await updateProject(request, env, params.projectId)),
  "GET /api/workspaces/:workspaceId/github/webhook": async ({ env, params, url }) =>
    json(
      withWebhookUrl(await getGitHubWebhookUseCase(params.workspaceId, createGitHubRepositoryUseCasePorts(env)), url),
    ),
  "POST /api/workspaces/:workspaceId/github/webhook": async ({ env, params, url }) => {
    requireDatabaseWhenDeployed(env);
    if (!hasDatabase(env)) throw new ApplicationError("database_required", 503);
    const created = await rotateGitHubWebhookSecretUseCase(params.workspaceId, createGitHubRepositoryUseCasePorts(env));
    return json(withWebhookUrl(created, url), 201);
  },
  "GET /api/projects/:projectId/github/events": async ({ env, params }) =>
    json(await listGitHubEvents(env, params.projectId)),
  "GET /api/projects/:projectId/webhook-events": async ({ env, params, url }) =>
    json(
      await createWebhookEventRepository(env).list(
        params.projectId,
        url.searchParams.get("status"),
        Math.min(Math.max(Number(url.searchParams.get("limit")) || 50, 1), 200),
      ),
    ),
  "POST /api/projects/:projectId/webhook-events/:eventId/retry": async ({ env, params }) =>
    json(await retryWebhookEvent(env, params.projectId, params.eventId)),
  "GET /api/projects/:projectId/webhook-endpoints": async ({ env, params }) =>
    json(await listWebhookEndpoints(env, params.projectId)),
  "POST /api/projects/:projectId/webhook-endpoints": async ({ request, env, params }) =>
    json(await createWebhookEndpoint(request, env, params.projectId), 201),
  "DELETE /api/projects/:projectId/webhook-endpoints/:endpointId": async ({ env, params }) => {
    await deleteWebhookEndpointUseCase(
      { projectId: params.projectId, endpointId: params.endpointId },
      createWebhookEndpointUseCasePorts(env),
    );
    return json({ ok: true });
  },
  "GET /api/projects/:projectId/notification-channels": async ({ env, params }) =>
    json(await listNotificationChannels(env, params.projectId)),
  "POST /api/projects/:projectId/notification-channels": async ({ request, env, params }) =>
    json(await createNotificationChannel(request, env, params.projectId), 201),
  "DELETE /api/projects/:projectId/notification-channels/:channelId": async ({ env, params }) => {
    await deleteNotificationChannelUseCase(
      { projectId: params.projectId, channelId: params.channelId },
      createNotificationUseCasePorts(env),
    );
    return json({ ok: true });
  },
  "GET /api/projects/:projectId/notifications": async ({ request, env, params }) =>
    json(await listNotifications(request, env, params.projectId)),
  "POST /api/projects/:projectId/notifications": async ({ request, env, params }) =>
    json(await sendNotification(request, env, params.projectId), 202),
  "GET /api/projects/:projectId/tasks": async ({ env, params }) => json(await listTasks(env, params.projectId)),
  "POST /api/projects/:projectId/tasks": async ({ request, env, access, params }) =>
    json(await createTask(env, params.projectId, await readJsonObject(request), restContext(access)), 201),
  "PATCH /api/projects/:projectId/tasks": async ({ request, env, access, params }) =>
    json(await updateTasks(env, params.projectId, await readJsonObject(request), restContext(access))),
  "GET /api/projects/:projectId/statuses": async ({ env, params }) =>
    json(await listTaskStatuses(env, params.projectId)),
  "POST /api/projects/:projectId/statuses": async ({ request, env, params }) =>
    json(await createTaskStatus(request, env, params.projectId), 201),
  "PATCH /api/projects/:projectId/statuses/:statusId": async ({ request, env, params }) =>
    json(await updateTaskStatus(request, env, params.projectId, params.statusId)),
  "GET /api/projects/:projectId/dependencies": async ({ env, params }) =>
    json(await listProjectDependencies(env, params.projectId)),
  // `?fields=summary`: the pages without their bodies (the tree); a page's body comes with GET /api/wiki/:pageId.
  "GET /api/projects/:projectId/wiki": async ({ env, params, request }) =>
    json(
      new URL(request.url).searchParams.get("fields") === "summary"
        ? await listWikiPageSummaries(env, params.projectId)
        : await listWikiPages(env, params.projectId),
    ),
  "POST /api/projects/:projectId/wiki": async ({ request, env, access, params }) =>
    json(await createWikiPage(env, access.user, params.projectId, await readJsonObject(request)), 201),
  "GET /api/tasks/:taskId": async ({ env, params }) => json(await getTask(env, params.taskId)),
  "PATCH /api/tasks/:taskId": async ({ request, env, access, params }) =>
    json(await updateTask(env, params.taskId, await readJsonObject(request), restContext(access))),
  "GET /api/tasks/:taskId/dependencies": async ({ env, params }) =>
    json(await listTaskDependencies(env, params.taskId)),
  "POST /api/tasks/:taskId/dependencies": async ({ request, env, params }) =>
    json(await createTaskDependency(env, params.taskId, await readJsonObject(request)), 201),
  "GET /api/tasks/:taskId/comments": async ({ request, env, params }) =>
    json(await listTaskComments(env, params.taskId, commentPageFrom(request))),
  "GET /api/projects/:projectId/milestones": async ({ env, params }) =>
    json(await listMilestones(env, params.projectId)),
  "POST /api/projects/:projectId/milestones": async ({ request, env, params }) =>
    json(await createMilestone(env, params.projectId, await readJsonObject(request)), 201),
  "PATCH /api/projects/:projectId/milestones/:milestoneId": async ({ request, env, params }) =>
    json(await updateMilestone(env, params.projectId, params.milestoneId, await readJsonObject(request))),
  "DELETE /api/projects/:projectId/milestones/:milestoneId": async ({ env, params }) => {
    await deleteMilestone(env, params.projectId, params.milestoneId);
    return new Response(null, { status: 204 });
  },
  "GET /api/projects/:projectId/categories": async ({ env, params }) =>
    json(await listTaskCategories(env, params.projectId)),
  "POST /api/projects/:projectId/categories": async ({ request, env, params }) =>
    json(await createTaskCategory(env, params.projectId, await readJsonObject(request)), 201),
  "PATCH /api/projects/:projectId/categories/:categoryId": async ({ request, env, params }) =>
    json(await updateTaskCategory(env, params.projectId, params.categoryId, await readJsonObject(request))),
  "GET /api/projects/:projectId/views": async ({ env, access, params }) =>
    json(await listSavedViews(env, access, params.projectId)),
  "POST /api/projects/:projectId/views": async ({ request, env, access, params }) =>
    json(await createSavedView(env, access, params.projectId, await readJsonObject(request)), 201),
  "PUT /api/projects/:projectId/views/order": async ({ request, env, access, params }) =>
    json(await reorderSavedViews(env, access, params.projectId, await readJsonObject(request))),
  "PATCH /api/projects/:projectId/views/:viewId": async ({ request, env, access, params }) =>
    json(await updateSavedView(env, access, params.projectId, params.viewId, await readJsonObject(request))),
  "DELETE /api/projects/:projectId/views/:viewId": async ({ env, access, params }) => {
    await deleteSavedView(env, access, params.projectId, params.viewId);
    return new Response(null, { status: 204 });
  },
  "GET /api/projects/:projectId/task-templates": async ({ env, params }) =>
    json(await listTaskTemplates(env, params.projectId)),
  "POST /api/projects/:projectId/task-templates": async ({ request, env, access, params }) =>
    json(await createTaskTemplate(env, access.user, params.projectId, await readJsonObject(request)), 201),
  "PUT /api/projects/:projectId/task-templates/order": async ({ request, env, params }) =>
    json(await reorderTaskTemplates(env, params.projectId, await readJsonObject(request))),
  "PATCH /api/projects/:projectId/task-templates/:templateId": async ({ request, env, params }) =>
    json(await updateTaskTemplate(env, params.projectId, params.templateId, await readJsonObject(request))),
  "DELETE /api/projects/:projectId/task-templates/:templateId": async ({ env, params }) => {
    await deleteTaskTemplate(env, params.projectId, params.templateId);
    return new Response(null, { status: 204 });
  },
  "DELETE /api/projects/:projectId/categories/:categoryId": async ({ env, params }) => {
    await deleteTaskCategory(env, params.projectId, params.categoryId);
    return new Response(null, { status: 204 });
  },
  // A POST although it changes nothing: starting an export is recorded in the audit log (route-audit.ts).
  "POST /api/projects/:projectId/export": async ({ env, params }) =>
    json(await projectExportManifest(env, params.projectId)),
  "GET /api/projects/:projectId/export/rows": async ({ env, url, params }) =>
    json(await projectExportRows(env, params.projectId, url)),
  "GET /api/tasks/:taskId/timeline": async ({ env, url, params }) =>
    json(await listTaskTimeline(env, params.taskId, Number(url.searchParams.get("limit")))),
  "POST /api/tasks/:taskId/comments": async ({ request, env, access, params }) =>
    json(await createTaskComment(env, access.user, params.taskId, await readJsonObject(request)), 201),
  "PATCH /api/tasks/:taskId/comments/:commentId": async ({ request, env, access, params }) =>
    json(await updateTaskComment(env, access.user, params.taskId, params.commentId, await readJsonObject(request))),
  "GET /api/tasks/:taskId/attachments": async ({ env, params }) =>
    json(await listAttachments(env, "task", params.taskId)),
  "POST /api/tasks/:taskId/attachments": async ({ request, env, access, params }) =>
    json(await uploadAttachment(request, env, access.user, "task", params.taskId), 201),
  "GET /api/wiki/:pageId": async ({ env, params }) => json(await getWikiPage(env, params.pageId)),
  "PATCH /api/wiki/:pageId": async ({ request, env, access, params }) =>
    json(await updateWikiPage(env, access.user, params.pageId, await readJsonObject(request))),
  "PATCH /api/wiki/:pageId/parent": async ({ request, env, params }) =>
    json(await moveWikiPage(env, params.pageId, await readJsonObject(request))),
  "GET /api/wiki/:pageId/revisions": async ({ env, params }) => json(await listWikiRevisions(env, params.pageId)),
  "GET /api/wiki/:pageId/revisions/:revisionId": async ({ env, params }) =>
    json(await getWikiRevision(env, params.pageId, params.revisionId)),
  "POST /api/wiki/:pageId/revisions/:revisionId/restore": async ({ request, env, access, params }) => {
    const body = await readOptionalJsonObject(request);
    return json(await restoreWikiRevision(env, access.user, params.pageId, params.revisionId, body));
  },
  "GET /api/wiki/:pageId/attachments": async ({ env, params }) =>
    json(await listAttachments(env, "wiki_page", params.pageId)),
  "POST /api/wiki/:pageId/attachments": async ({ request, env, access, params }) =>
    json(await uploadAttachment(request, env, access.user, "wiki_page", params.pageId), 201),
  "GET /api/attachments/:attachmentId/content": async ({ request, env, params }) =>
    attachmentContent(request, env, params.attachmentId),
} satisfies RouteHandlers;

/** The handler of every route in the access table: the compiler checks that none is missing. */
export const apiHandlers = {
  ...coreRoutes,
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

/**
 * Each message is handled on its own: one that fails is retried by itself (with a growing delay) and the others
 * are acknowledged. A message of a type this Worker does not know (sent by a newer one, during a rollout or before a
 * rollback) is not dropped: it waits longer between tries, so the newer version can take it once it runs everywhere,
 * and once its retries are used up it goes to the dead-letter queue, whose consumer records it (docs/updates.md).
 */
async function handleQueue(batch: MessageBatch<ProjectFlareQueueMessage>, env: Env): Promise<void> {
  const failures = createQueueFailureRepository(env);
  if (isDeadLetterQueue(batch.queue)) {
    for (const message of batch.messages) {
      try {
        await failures.recordDeadLetter(batch.queue, message, new Date().toISOString());
        // The message itself is in queue_failures: it can hold a webhook's whole payload, which logs should not.
        console.error(`dead letter ${message.id}: ${message.body?.type}`);
        message.ack();
      } catch (error) {
        console.error(error);
        message.retry();
      }
    }
    return;
  }
  const readOnly = (await instanceSettings(env)).state === "read_only";
  for (const message of batch.messages) {
    if (readOnly) {
      // Work the database still holds is redone after read-only ends (the outbox, due recurrences, the overdue
      // scan, by cron); the rest waits in the queue (docs/limits.md).
      if (["outbox.dispatch", "recurrence.run", "automation.overdue_scan"].includes(message.body?.type)) message.ack();
      else message.retry({ delaySeconds: 300 });
      continue;
    }
    try {
      await handleQueueMessage(env, message.body);
      message.ack();
    } catch (error) {
      if (error instanceof WebhookEventBusy) {
        message.retry({ delaySeconds: Math.min(300, 15 * 2 ** message.attempts) });
        continue;
      }
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`queue message ${message.id} failed: ${reason}`);
      message.retry({
        delaySeconds: error instanceof UnknownQueueMessage ? 900 : Math.min(300, 15 * 2 ** message.attempts),
      });
      // Kept with its error, to find what failed; recording it must not stop the batch.
      await failures
        .recordFailure(batch.queue, message, reason.slice(0, 1000), new Date().toISOString())
        .catch((recordError: unknown) => console.error(recordError));
    }
  }
}

/** The dead-letter queue is the events queue's name with "-dlq" (wrangler.toml, scripts/cloudflare). */
export function isDeadLetterQueue(queue: string) {
  return queue.endsWith("-dlq");
}

/** The fields each type needs, checked before it is handled: a message without them fails (and ends in the DLQ). */
const requiredQueueFields: Record<ProjectFlareQueueMessage["type"], string[]> = {
  "github.webhook": ["eventId", "eventName"],
  "generic.task.created": ["projectId"],
  "automation.overdue_scan": ["today"],
  "automation.evaluate": ["projectId", "taskId"],
  "outbox.dispatch": ["id"],
  "recurrence.run": ["recurrenceId", "occurrenceDate"],
};

function checkQueueMessage(body: ProjectFlareQueueMessage) {
  const message = body as unknown as Record<string, unknown>;
  const fields = requiredQueueFields[body?.type];
  if (!fields) return;
  const missing = fields.filter((field) => typeof message[field] !== "string" || !message[field]);
  if (body.type === "automation.evaluate" && typeof body.trigger?.kind !== "string") missing.push("trigger");
  if (body.type === "automation.overdue_scan" && typeof body.after?.id !== "string") missing.push("after");
  if (missing.length) throw new Error(`invalid ${body.type} message: missing ${missing.join(", ")}`);
}

/** A message from another version of the Worker (its type is not one this version handles). */
/** Another consumer is handling the GitHub event: retried later, not recorded as a failure. */
class WebhookEventBusy extends Error {
  constructor(eventId: string) {
    super(`webhook event ${eventId} is being processed`);
  }
}

class UnknownQueueMessage extends Error {
  constructor(type: string) {
    super(`unknown queue message type: ${type}`);
  }
}

async function handleQueueMessage(env: Env, body: ProjectFlareQueueMessage): Promise<void> {
  checkQueueMessage(body);
  switch (body?.type) {
    case "github.webhook":
      return processGitHubQueueMessage(env, body);
    case "outbox.dispatch":
      return processOutbox(env, body.id);
    case "generic.task.created":
      // No longer sent (a webhook's task is notified as any new task): kept for one release, for messages
      // still in the queue during the deploy.
      return notifyProject(env, body.projectId, {
        title: "Webhook task created",
        body: `A ${body.source || "generic"} webhook created a task.`,
        source: "generic_webhook",
      });
    case "automation.overdue_scan":
      // No longer sent (one cron pass is bounded, and the next one goes on with what it left): kept for one
      // release, for messages still in the queue during the deploy. The next pass reaches those tasks.
      return;
    case "automation.evaluate":
      // Finished runs and actions are recorded, so a retry only runs what is left.
      return evaluateAutomations(env, body);
    case "recurrence.run":
      // The occurrence's run is recorded first: a message handled twice makes one task.
      return runRecurrence(env, body);
    default:
      throw new UnknownQueueMessage(String((body as { type?: unknown }).type));
  }
}

/** A change made in the app (or by a script with Cloudflare Access). */
function restContext(access: RequestAccess) {
  return {
    actorUserId: access.user.id,
    actorType: "user" as const,
    source: "ui" as const,
    operationId: crypto.randomUUID(),
    automationDepth: 0,
  };
}

/** The organizations the user belongs to, each with the user's role there (my_role). */
async function listWorkspaces(env: Env, access: RequestAccess) {
  if (!hasDatabase(env)) return demoWorkspaces().map((workspace) => ({ ...workspace, my_role: "owner" as const }));
  const workspaces = await listWorkspacesUseCase(access.user.id, createProjectUseCasePorts(env));
  // An API token sees only its own organization.
  return access.token ? workspaces.filter((workspace) => workspace.id === access.token?.workspaceId) : workspaces;
}

async function createWorkspace(request: Request, env: Env, user: AccessUser) {
  const body = await readJsonObject<Partial<Workspace>>(request);
  return createWorkspaceUseCase(
    {
      name: body.name,
      ownerUserId: user.id,
    },
    createProjectUseCasePorts(env),
  );
}

async function installPlugin(request: Request, env: Env, workspaceId: string) {
  const body = await readJsonObject<{
    pluginId?: string;
    plugin_id?: string;
    approvedCapabilities?: string[];
    approved_capabilities?: string[];
    settings?: Record<string, unknown> | null;
  }>(request);

  return installPluginUseCase(
    {
      workspaceId,
      pluginId: (body.pluginId ?? body.plugin_id)?.trim() || "",
      approvedCapabilities: pluginCapabilitiesFrom(body.approvedCapabilities ?? body.approved_capabilities),
      settings: body.settings ?? null,
    },
    createPluginPorts(env),
  );
}

async function setPluginEnabled(request: Request, env: Env, workspaceId: string, pluginId: string) {
  const body = await readJsonObject<{ enabled?: boolean }>(request);
  return setPluginEnabledUseCase(workspaceId, pluginId, body.enabled !== false, createPluginPorts(env));
}

async function invokePluginRoute(request: Request, env: Env, workspaceId: string, pluginId: string, routeName: string) {
  const input =
    request.method === "POST" && request.headers.get("content-type")?.includes("application/json")
      ? await readJsonObject<Record<string, unknown>>(request)
      : Object.fromEntries(new URL(request.url).searchParams.entries());

  const result = await invokePluginRouteUseCase(
    {
      workspaceId,
      pluginId,
      routeName,
      method: request.method === "GET" ? "GET" : "POST",
      input,
    },
    createPluginPorts(env),
  );

  if (!result.ok)
    return jsonError(String((result.data as { error?: string }).error || "plugin_route_failed"), result.status ?? 500);
  return result.data;
}

function pluginCapabilitiesFrom(value: string[] | undefined): PluginCapability[] {
  return (value ?? []).filter((capability): capability is PluginCapability => typeof capability === "string");
}

/** The signed-in user and the organizations they belong to (empty when they have not been invited yet). */
async function getMe(env: Env, access: RequestAccess) {
  const workspaces = await listWorkspaces(env, access);
  return { ...access.user, workspaces: workspaces.map((workspace) => ({ id: workspace.id, role: workspace.my_role })) };
}

/** Changes the signed-in user's own profile (only the name: the email belongs to Cloudflare Access). */
async function updateMe(request: Request, env: Env, access: RequestAccess) {
  if (!hasDatabase(env)) throw new ApplicationError("database_required", 503);
  const { name } = await updateProfileUseCase(
    access.user.id,
    await readJsonObject<{ name?: unknown }>(request),
    createUserUseCasePorts(env),
  );
  access.user.name = name;
}

async function createProject(request: Request, env: Env, user: AccessUser, workspaceId: string) {
  const body = await readJsonObject<
    Partial<Project> & {
      startsOn?: string | null;
      dueOn?: string | null;
      githubRepositoryUrl?: string | null;
      members?: { userId?: unknown; role?: unknown }[];
    }
  >(request);
  return createProjectUseCase(
    {
      workspaceId,
      ownerUserId: user.id,
      name: body.name,
      slug: body.slug,
      key: body.key,
      members: body.members,
      description: body.description,
      status: body.status,
      startsOn: body.startsOn ?? body.starts_on,
      dueOn: body.dueOn ?? body.due_on,
      githubRepositoryUrl: body.githubRepositoryUrl ?? body.github_repository_url,
    },
    createProjectUseCasePorts(env),
  );
}

async function updateProject(request: Request, env: Env, projectId: string) {
  const body = await readJsonObject<
    Partial<Project> & {
      startsOn?: string | null;
      dueOn?: string | null;
      githubRepositoryUrl?: string | null;
    }
  >(request);
  return updateProjectUseCase(
    projectId,
    {
      name: body.name,
      slug: body.slug,
      key: body.key,
      icon: body.icon,
      color: body.color,
      description: body.description,
      status: body.status,
      // null clears a date, so a key that is there counts even when null.
      startsOn: "startsOn" in body ? body.startsOn : body.starts_on,
      dueOn: "dueOn" in body ? body.dueOn : body.due_on,
      githubRepositoryUrl: body.githubRepositoryUrl ?? body.github_repository_url,
    },
    createProjectUseCasePorts(env),
  );
}

/** The full URL to enter in GitHub, on this Worker's own origin. */
function withWebhookUrl<T extends { path: string | null }>(webhook: T, url: URL): T & { url: string | null } {
  return { ...webhook, url: webhook.path ? `${url.origin}${webhook.path}` : null };
}

/** The organization's repositories, but those linked to a project only to people who can open the project. */
async function listGitHubRepositories(env: Env, access: RequestAccess, workspaceId: string) {
  const repositories = await listGitHubRepositoriesUseCase(workspaceId, createGitHubRepositoryUseCasePorts(env));
  if (!hasDatabase(env)) return demoGitHubRepositories(workspaceId);
  const projectIds = [...new Set(repositories.flatMap((repository) => repository.project_id ?? []))];
  const visible = new Set(
    (await access.visibleProjects(projectIds.map((id) => ({ id, workspace_id: workspaceId })))).map(({ id }) => id),
  );
  return repositories.filter((repository) => !repository.project_id || visible.has(repository.project_id));
}

async function createGitHubRepository(request: Request, env: Env, workspaceId: string) {
  const body = await readJsonObject<{
    projectId?: string | null;
    project_id?: string | null;
    owner?: string | null;
    name?: string | null;
    repositoryUrl?: string | null;
    repository_url?: string | null;
  }>(request);
  return createGitHubRepositoryUseCase(
    {
      workspaceId,
      projectId: body.projectId ?? body.project_id,
      owner: body.owner,
      name: body.name,
      repositoryUrl: body.repositoryUrl ?? body.repository_url,
    },
    createGitHubRepositoryUseCasePorts(env),
  );
}

async function listWebhookEndpoints(env: Env, projectId: string) {
  const endpoints = await listWebhookEndpointsUseCase(projectId, createWebhookEndpointUseCasePorts(env));
  return hasDatabase(env) ? endpoints : demoWebhookEndpoints(projectId);
}

async function createWebhookEndpoint(request: Request, env: Env, projectId: string) {
  const body = await readJsonObject<{
    name?: string | null;
    defaultPriority?: string | null;
    default_priority?: string | null;
    source?: string | null;
  }>(request);
  return createWebhookEndpointUseCase(
    {
      projectId,
      baseUrl: request.url,
      name: body.name,
      source: body.source,
      defaultPriority: body.defaultPriority ?? body.default_priority,
    },
    createWebhookEndpointUseCasePorts(env),
  );
}

async function listNotificationChannels(env: Env, projectId: string) {
  return listNotificationChannelsUseCase(projectId, createNotificationUseCasePorts(env));
}

async function createNotificationChannel(request: Request, env: Env, projectId: string) {
  const body = await readJsonObject<
    Partial<NotificationChannel> & { channelType?: string | null; targetUrl?: string | null }
  >(request);
  return createNotificationChannelUseCase(
    {
      projectId,
      name: body.name,
      channelType: body.channelType ?? body.channel_type,
      targetUrl: body.targetUrl ?? body.target_url,
    },
    createNotificationUseCasePorts(env),
  );
}

/** Sends a notification to the project's channels (the REST twin of the MCP notifications.send tool). */
async function sendNotification(request: Request, env: Env, projectId: string) {
  const body = await readJsonObject<{ title?: unknown; body?: unknown }>(request);
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const text = typeof body.body === "string" ? body.body.trim() : "";
  if (!title || !text) throw new ApplicationError("notification_title_and_body_required", 400);
  await notifyProject(env, projectId, { title, body: text, source: "api" });
  return { sent: true };
}

async function listNotifications(request: Request, env: Env, projectId: string) {
  const limit = Number(new URL(request.url).searchParams.get("limit") ?? "30");
  return listNotificationsUseCase(projectId, createNotificationUseCasePorts(env), limit, cursorFrom(request));
}

async function listTaskStatuses(env: Env, projectId: string) {
  return listTaskStatusesUseCase(projectId, createTaskUseCasePorts(env));
}

/**
 * A status flag as clients send it: true or false, or 0 or 1 as the API returns it (the web app sends back what it
 * read). Anything else, such as the string "false", goes on to be refused by the use case.
 */
function statusFlag(value: unknown): unknown {
  return value === 0 || value === 1 ? value === 1 : value;
}

async function createTaskStatus(request: Request, env: Env, projectId: string) {
  const body = await readJsonObject<Record<string, unknown>>(request);
  return createTaskStatusUseCase(
    {
      projectId,
      name: body.name,
      color: typeof body.color === "string" ? body.color : null,
      isDone: statusFlag(body.isDone ?? body.is_done),
      isArchived: statusFlag(body.isArchived ?? body.is_archived),
    },
    createTaskUseCasePorts(env),
  );
}

async function updateTaskStatus(request: Request, env: Env, projectId: string, statusId: string) {
  const body = await readJsonObject<Record<string, unknown>>(request);
  return updateTaskStatusUseCase(
    {
      projectId,
      statusId,
      name: body.name,
      color: typeof body.color === "string" ? body.color : null,
      position: body.position,
      isDone: statusFlag(body.isDone ?? body.is_done),
      isArchived: statusFlag(body.isArchived ?? body.is_archived),
    },
    createTaskUseCasePorts(env),
  );
}

async function listAttachments(env: Env, ownerType: AttachmentOwnerType, ownerId: string) {
  return listAttachmentsUseCase({ ownerType, ownerId }, createAttachmentUseCasePorts(env));
}

async function uploadAttachment(
  request: Request,
  env: Env,
  user: AccessUser,
  ownerType: AttachmentOwnerType,
  ownerId: string,
) {
  // A body that is not multipart form data (or is cut off) is the caller's mistake: 400 (413 past the limit).
  const form = await request.formData().catch(() => {
    throw bodyCutOff(request) ?? new ApplicationError("invalid_form_data", 400);
  });
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApplicationError("attachment_file_required", 400);

  return uploadAttachmentUseCase(
    {
      ownerType,
      ownerId,
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      body: await file.arrayBuffer(),
      createdByUserId: user.id,
    },
    createAttachmentUseCasePorts(env),
  );
}

async function attachmentContent(request: Request, env: Env, attachmentId: string) {
  // The caller's access was checked just now: a copy the browser kept may be shown again.
  if (request.headers.get("if-none-match")?.includes(attachmentEtag(attachmentId))) {
    return new Response(null, {
      status: 304,
      headers: { etag: attachmentEtag(attachmentId), "cache-control": "private, no-cache" },
    });
  }
  const content = await getAttachmentContentUseCase(attachmentId, createAttachmentUseCasePorts(env));
  return new Response(content.body, {
    headers: {
      ...attachmentHeaders(content.attachment, content.contentType),
      "content-length": String(content.byteSize),
    },
  });
}

/**
 * A GitHub delivery: to the installation-wide URL (signed with GITHUB_WEBHOOK_SECRET; the organization that recorded
 * the repository gets it), or to an organization's own URL, `integrationId` (signed with that organization's secret;
 * only its own repositories get it).
 */
async function handleGitHubWebhook(request: Request, env: Env, integrationId?: string) {
  let workspaceId: string | null = null;
  let secret = env.GITHUB_WEBHOOK_SECRET;
  if (integrationId !== undefined) {
    // Checked before the body is read. An unknown URL is answered as a wrong signature: it does not say which exist.
    const target = await findGitHubWebhookTarget(env, integrationId);
    if (!target) return jsonError("invalid_github_signature", 401);
    workspaceId = target.workspaceId;
    secret = target.secret;
  }
  const rawBody = await request.text();
  const eventName = request.headers.get("X-GitHub-Event") || "unknown";
  const deliveryId = request.headers.get("X-GitHub-Delivery");
  const signature = request.headers.get("X-Hub-Signature-256");

  if (secret) {
    const verified = await verifyGitHubSignature(rawBody, signature, secret);
    if (!verified) return jsonError("invalid_github_signature", 401);
  } else if (!isDevelopmentMode(env)) {
    // Without a secret anyone could post events: a deployed Worker refuses them until the secret is set.
    return jsonError("github_webhook_secret_not_configured", 503);
  }

  requireDatabaseWhenDeployed(env);
  let payload: GitHubWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as GitHubWebhookPayload;
  } catch {
    return jsonError("invalid_json", 400);
  }
  // Valid JSON that is not an object (null, a number, a list) is no delivery: refused, not a 500 below.
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return jsonError("invalid_json", 400);
  const repositoryFullName = payload.repository?.full_name || repositoryFullNameFromPayload(payload);
  const projectId =
    hasDatabase(env) && repositoryFullName
      ? await findProjectIdForGitHubRepository(env, repositoryFullName, workspaceId)
      : null;

  // Once per delivery: GitHub's "Redeliver" of a finished one does nothing; of one that failed or is still
  // queued, it is sent again (a manual way to recover).
  const events = createWebhookEventRepository(env);
  const received = await events.receive({
    id: crypto.randomUUID(),
    source: "github",
    scope: workspaceId ?? "",
    externalId: deliveryId,
    projectId,
    eventType: `${eventName}.${payload.action || "received"}`,
    payload: rawBody,
  });
  const eventId = received.event?.id ?? crypto.randomUUID();
  const finished = received.repeat && finishedWebhookStatuses.includes(received.event?.status ?? "");
  if (!finished) {
    if (received.repeat) await events.markQueued(eventId);
    await sendGitHubEvent(env, {
      type: "github.webhook",
      eventId,
      deliveryId,
      eventName,
      action: payload.action || null,
      repositoryFullName,
      ...(workspaceId ? { workspaceId } : {}),
      // Without a database there is nowhere to read it back from.
      ...(received.event ? {} : { payload }),
    });
  }

  return {
    accepted: true,
    eventId,
    duplicate: received.repeat,
    queued: Boolean(env.PROJECTFLARE_QUEUE),
    repositoryFullName,
    projectId,
    signatureVerified: Boolean(secret),
  };
}

/**
 * To the queue, or handled at once without one. The message carries the event's id, not its payload (a queue
 * message holds at most 128 KB): the consumer reads the payload from webhook_events.
 */
async function sendGitHubEvent(env: Env, message: GitHubQueueMessage) {
  if (!env.PROJECTFLARE_QUEUE) {
    // Handled at once: another request handling the same event finishes it.
    return processGitHubQueueMessage(env, message).catch((error: unknown) => {
      if (!(error instanceof WebhookEventBusy)) throw error;
    });
  }
  try {
    await env.PROJECTFLARE_QUEUE.send(message);
  } catch (error) {
    // The event is kept: the cron sends it again, and the delivery is answered as received.
    console.error(`github event ${message.eventId} not queued`, error);
    if (!message.payload) await createWebhookEventRepository(env).markFailed(message.eventId, queueSendFailed);
    else throw error;
  }
}

/** GitHub events that could not be queued when they came: sent again by the cron. */
async function resendUnsentGitHubEvents(env: Env, limit = 100) {
  if (!env.PROJECTFLARE_QUEUE) return;
  const events = createWebhookEventRepository(env);
  for (const event of await events.listUnsent(limit)) {
    if (event.project_id) await retryWebhookEvent(env, event.project_id, event.id);
  }
}

async function processGitHubQueueMessage(env: Env, message: GitHubQueueMessage) {
  const events = createWebhookEventRepository(env);
  const event = await events.find(message.eventId);
  // Finished already (a redelivered message): nothing to do again.
  if (event && finishedWebhookStatuses.includes(event.status)) return;
  // Messages sent before payloads stayed in the database carry theirs.
  const payload = message.payload ?? (event ? (JSON.parse(event.payload_json) as GitHubWebhookPayload) : null);
  if (!payload) return;
  // One consumer at a time: a redelivery of an event still queued sends a second message, and two consumers must
  // not handle it together. The one that does not get it is retried, and then finds it finished (or free again).
  if (event && !(await events.claim(message.eventId))) {
    const now = await events.find(message.eventId);
    if (!now || finishedWebhookStatuses.includes(now.status)) return;
    throw new WebhookEventBusy(message.eventId);
  }
  try {
    await processGitHubWebhookUseCase(
      {
        eventId: message.eventId,
        eventName: message.eventName,
        repositoryFullName: message.repositoryFullName,
        projectId: message.projectId ?? null,
        workspaceId: message.workspaceId ?? null,
        payload,
      },
      createGitHubSyncPorts(
        env,
        (projectId, input) => notifyProject(env, projectId, input),
        async (taskId, patch) => void (await updateTask(env, taskId, patch, webhookContext(message.eventId))),
        async (input) =>
          (
            await createTask(
              env,
              input.projectId,
              {
                title: input.title,
                description: input.description,
                status: input.status,
                // A closed issue makes a finished task (the done status also sets its completion time).
                progress: input.done ? 100 : 0,
                source: "github",
                external_url: input.issueUrl,
                github_issue_url: input.issueUrl,
              },
              webhookContext(message.eventId),
            )
          ).id,
      ),
    );
  } catch (error) {
    // Kept with the error, to be found and retried; thrown again for the queue's own retries.
    await events.markFailed(message.eventId, error instanceof Error ? error.message : String(error));
    throw error;
  }
}

/**
 * Sends a failed GitHub event of the project again, from its saved payload. The caller may act on this project
 * only: if the repository has since been linked to another project, the event is skipped there, not processed.
 */
async function retryWebhookEvent(env: Env, projectId: string, eventId: string) {
  const events = createWebhookEventRepository(env);
  const event = await events.find(eventId);
  if (!event || event.project_id !== projectId || event.source !== "github") {
    throw new ApplicationError("webhook_event_not_found", 404);
  }
  if (event.status !== "failed") throw new ApplicationError("webhook_event_not_failed", 409);
  const payload = JSON.parse(event.payload_json) as GitHubWebhookPayload;
  const [eventName = "unknown"] = event.event_type.split(".");
  await events.markQueued(eventId);
  await sendGitHubEvent(env, {
    type: "github.webhook",
    eventId,
    deliveryId: null,
    eventName,
    action: payload.action || null,
    repositoryFullName: payload.repository?.full_name || repositoryFullNameFromPayload(payload),
    projectId,
    // Sent to an organization's own URL: still only that organization's repositories.
    ...(event.scope ? { workspaceId: event.scope } : {}),
  }).catch((error: unknown) => console.error(error));
  const after = await events.find(eventId);
  return { queued: Boolean(env.PROJECTFLARE_QUEUE), status: after?.status ?? "queued", error: after?.error ?? null };
}

/** A change made by a webhook (GitHub, or a generic endpoint): no person, one operation per event. */
function webhookContext(eventId: string) {
  return {
    actorUserId: null,
    actorType: "system" as const,
    source: "webhook" as const,
    operationId: eventId,
    automationDepth: 0,
  };
}

async function handleGenericWebhook(request: Request, env: Env, projectId: string) {
  try {
    return await handleGenericWebhookUseCase(
      {
        endpointOrProjectId: projectId,
        token: bearerTokenFromRequest(request),
        // Read once the token is checked: the body of a sender without a valid token is never parsed.
        payload: () => readJsonObject<Record<string, unknown>>(request),
        idempotencyKey: request.headers.get("idempotency-key"),
        allowProjectUrls: env.GENERIC_WEBHOOK_PROJECT_URLS?.trim() === "true",
      },
      createGenericWebhookPorts(env, (input) =>
        createTask(
          env,
          input.projectId,
          {
            title: input.title,
            description: input.description,
            priority: input.priority,
            due_on: input.dueOn,
            source: input.source,
            external_url: input.externalUrl,
          },
          webhookContext(input.eventId),
        ),
      ),
    );
  } catch (error) {
    if (error instanceof ApplicationError) return jsonError(error.code, error.status, error.details);
    throw error;
  }
}

function bearerTokenFromRequest(request: Request): string | null {
  const auth = request.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return request.headers.get("x-projectflare-token");
}

/** `?limit=` and the cursor of a page of comments. */
function commentPageFrom(request: Request) {
  return { limit: Number(new URL(request.url).searchParams.get("limit") ?? "20"), before: cursorFrom(request) };
}

/** `?before=<created_at>&beforeId=<id>` asks for items older than that one (newest first). */
function cursorFrom(request: Request) {
  const params = new URL(request.url).searchParams;
  const createdAt = params.get("before");
  const id = params.get("beforeId");
  return createdAt && id ? { createdAt, id } : null;
}
