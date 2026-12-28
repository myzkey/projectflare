import {
  handleGenericWebhookUseCase,
  type TaskReceipt,
} from "@projectflare/core/application/usecases/handle-generic-webhook";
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
import {
  listGitHubEventsUseCase,
  listWebhookEventsUseCase,
  processGitHubEventUseCase,
  purgeWebhookEventsUseCase,
  receiveGitHubDeliveryUseCase,
  resendUnsentGitHubEventsUseCase,
  retryWebhookEventUseCase,
} from "@projectflare/core/application/usecases/webhook-events";
import { attachmentEtag, attachmentHeaders, type AttachmentOwnerType } from "@projectflare/core/domain/attachment";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { taskCursorHeader } from "@projectflare/core/domain/task-changes";
import type { Task } from "@projectflare/core/domain/task";
import { presentTask, presentTaskStatus, presentTaskStatuses } from "../task-presenter";
import { constraintError } from "../../infrastructure/database/constraint-errors";
import {
  type GitHubWebhookPayload,
  parseGitHubDelivery,
  repositoryFullNameFromPayload,
} from "@projectflare/core/domain/github";
import { type InstanceOperation, readOnlyQueueAction } from "@projectflare/core/domain/instance";
import { instanceWritableUseCase, runInstanceCommand } from "@projectflare/core/application/usecases/manage-instance";
import { presentProject, type ProjectJson } from "../project-presenter";
import { presentAttachment, presentAttachments } from "../attachment-presenter";
import { presentUserWorkspaces, presentWorkspace } from "../workspace-presenter";
import {
  presentGitHubEventSummaries,
  presentWebhookEndpoint,
  presentWebhookEndpoints,
  presentWebhookEventSummaries,
} from "../webhook-presenter";
import { presentGitHubRepositories, presentGitHubRepository } from "../github-repository-presenter";
import { presentInstalledPlugin, presentInstalledPlugins } from "../plugin-presenter";
import {
  presentNotificationChannel,
  presentNotificationChannels,
  presentNotifications,
} from "../notification-presenter";
import { verifyGitHubSignature } from "@projectflare/core/domain/security";
import { WebhookEventBusyError } from "@projectflare/core/domain/webhook";
import type { GitHubQueueMessage } from "@projectflare/core/ports/queue";
import type { GitHubDeliveryPorts } from "@projectflare/core/ports/webhook-events";
import {
  deleteOldAutomationBudgets,
  evaluateQueuedAutomations,
  resumeStalledAutomations,
  runOverdueAutomations,
} from "../automation/automation-runner";
import { runDueRecurrences, runRecurrence } from "../automation/recurrence-runner";
import { recurrenceRoutes } from "./recurrence-routes";
import { importRoutes } from "./import-routes";
import { backupRoute, isBackupPath } from "./backup-routes";
import { controlPlaneInstanceRoute, instanceRoutes } from "./instance-routes";
import { historyRoutes } from "./history-routes";
import { inboxRoutes } from "./inbox-routes";
import {
  createAttachmentUseCasePorts,
  createGenericWebhookPorts,
  createGitHubLinkedProjectRepository,
  createGitHubRepositoryReadPorts,
  createGitHubRepositoryUseCasePorts,
  createGitHubSyncPorts,
  createGitHubWebhookSecretPorts,
  createGitHubWebhookTargetRepository,
  createNotificationUseCasePorts,
  createProjectReadPorts,
  createProjectUseCasePorts,
  createQueueFailureRepository,
  createTaskUseCasePorts,
  createUserUseCasePorts,
  createWebhookEndpointReadPorts,
  createWebhookEndpointUseCasePorts,
  createWebhookEventRepository,
  instanceStatePorts,
  refuseDemoOnDeployedWorker,
} from "../../infrastructure/adapters";
import { processOutbox, redeliverOutbox } from "../automation/task-flow";
import { systemClock } from "../../infrastructure/clock";
import { type Env, isDevelopmentMode, isManagedMode, type QueuedMessage } from "../../infrastructure/cloudflare/env";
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
import { callerAddress, limitRate, refuseCrossSite, requireContentType, requireStored } from "./request-guards";
import type { RouteHandler, RouteHandlers } from "./api-route";
import {
  createPluginPorts,
  createTask,
  createTaskFrom,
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
  listTaskChanges,
  listTasks,
  getTask,
  getTaskRelatives,
  listWorkspaceTasks,
  projectTaskFigures,
  listWikiPageTree,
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
import { cliRestPath, handleCliRequest } from "./cli-routes";
import { onboardingRoutes } from "./onboarding-routes";
import { announcementRoutes } from "./announcement-routes";
import { systemUpdateRoutes } from "./system-update-routes";
import { htmlResponse, json, jsonError } from "./responses";
import { withAudit } from "./route-audit";
import { bodyCutOff, maxBodyBytes, withLimitedBody } from "./request-limits";
import { withDatabase } from "../../infrastructure/database/database";
import { readJsonObject, readOptionalJsonObject } from "./request-body";

export default {
  /** Each entry point gets its own database connection (for Postgres), closed when it is done. */
  fetch(request: Request, env: Env): Promise<Response> {
    return withDatabase(env, (scoped) => handleFetch(request, scoped));
  },

  queue(batch: MessageBatch<QueuedMessage>, env: Env): Promise<void> {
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
        if (!(await instanceWritableUseCase(instanceStatePorts(scoped)))) return;
        // The work of task changes that could not be sent (or done, without a queue) when they were saved.
        await redeliverOutbox(scoped).catch((error: unknown) => console.error(error));
        await resendUnsentGitHubEventsUseCase(gitHubDeliveryPorts(scoped)).catch((error: unknown) =>
          console.error(error),
        );
        // Webhook events: finished ones kept 30 days (a repeat within them is recognized), failed or stale ones 7.
        await purgeWebhookEventsUseCase(systemClock.now(), {
          webhookEvents: createWebhookEventRepository(scoped),
        }).catch((error: unknown) => console.error(error));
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
      return json(
        await runInstanceCommand("write", instanceStatePorts(env), () =>
          handleGenericWebhook(request, env, decodePathPart(generic[1] as string)),
        ),
        202,
      );
    }

    // A command-line client with an API token: never Cloudflare Access (cli-routes.ts, docs/api-cli.md).
    if (cliRestPath(path) !== null) return await handleCliRequest(request, env, url, apiHandlers);

    refuseCrossSite(request);
    const user = await getOrCreateAccessUser(request, env);
    await limitRate(request, env, `user:${user.id}`);
    refuseDemoOnDeployedWorker(env);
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

/** Organizations, projects, tasks, wiki pages, attachments, notifications, plugins and GitHub. */
export const coreRoutes = {
  "GET /api/me": async ({ env, access }) => json(await getMe(env, access)),
  "PATCH /api/me": async ({ request, env, access }) => {
    await updateMe(request, env, access);
    return json(await getMe(env, access));
  },
  "GET /api/plugins/catalog": async ({ env }) => json(await listPluginCatalogUseCase(createPluginPorts(env))),
  "GET /api/workspaces": async ({ env, access }) => json(presentUserWorkspaces(await listWorkspaces(env, access))),
  "POST /api/workspaces": async ({ request, env, access }) =>
    json(presentWorkspace(await createWorkspace(request, env, access.user)), 201),
  "GET /api/workspaces/:workspaceId/plugins": async ({ env, params }) =>
    json(presentInstalledPlugins(await listInstalledPluginsUseCase(params.workspaceId, createPluginPorts(env)))),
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
    refuseDemoOnDeployedWorker(env);
    // The demo stores no webhook secret (503).
    const ports = requireStored(createGitHubWebhookSecretPorts(env));
    const created = await rotateGitHubWebhookSecretUseCase(params.workspaceId, ports);
    return json(withWebhookUrl(created, url), 201);
  },
  "GET /api/projects/:projectId/github/events": async ({ env, params }) =>
    json(
      presentGitHubEventSummaries(
        await listGitHubEventsUseCase(params.projectId, { webhookEvents: createWebhookEventRepository(env) }),
      ),
    ),
  "GET /api/projects/:projectId/webhook-events": async ({ env, params, url }) =>
    json(
      presentWebhookEventSummaries(
        await listWebhookEventsUseCase(
          {
            projectId: params.projectId,
            status: url.searchParams.get("status"),
            limit: url.searchParams.get("limit"),
          },
          { webhookEvents: createWebhookEventRepository(env) },
        ),
      ),
    ),
  "POST /api/projects/:projectId/webhook-events/:eventId/retry": async ({ env, params }) =>
    json(
      await retryWebhookEventUseCase(
        { projectId: params.projectId, eventId: params.eventId },
        gitHubDeliveryPorts(env),
      ),
    ),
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
  // The whole list, with the cursor its changes can be read from in `x-task-cursor` (none: read it whole again);
  // `?changedSince=<cursor>`: only what changed since (docs/limits.md, "Changes of the task list").
  "GET /api/projects/:projectId/tasks": async ({ env, url, params }) => {
    const changedSince = url.searchParams.get("changedSince");
    if (changedSince !== null) return json(await listTaskChanges(env, params.projectId, changedSince));
    const { tasks, cursor } = await listTasks(env, params.projectId);
    const response = json(tasks);
    if (cursor !== null) response.headers.set(taskCursorHeader, cursor);
    return response;
  },
  "POST /api/projects/:projectId/tasks": async ({ request, env, access, params, operationId }) =>
    json(await createTask(env, params.projectId, await readJsonObject(request), restContext(access, operationId)), 201),
  "PATCH /api/projects/:projectId/tasks": async ({ request, env, access, params, operationId }) =>
    json(await updateTasks(env, params.projectId, await readJsonObject(request), restContext(access, operationId))),
  "GET /api/projects/:projectId/statuses": async ({ env, params }) =>
    json(await listTaskStatuses(env, params.projectId)),
  "POST /api/projects/:projectId/statuses": async ({ request, env, params }) =>
    json(await createTaskStatus(request, env, params.projectId), 201),
  "PATCH /api/projects/:projectId/statuses/:statusId": async ({ request, env, params }) =>
    json(await updateTaskStatus(request, env, params.projectId, params.statusId)),
  // `?fields=edges`: only the two tasks of each dependency, without their titles or the time (the app's chart).
  "GET /api/projects/:projectId/dependencies": async ({ env, url, params }) =>
    json(
      await listProjectDependencies(
        env,
        params.projectId,
        url.searchParams.get("fields") === "edges" ? "edges" : "all",
      ),
    ),
  // The pages as the tree lists them (id, parentPageId, title, revision), with or without `?fields=summary` (which
  // older clients send); the rest of a page, its body too, comes with GET /api/wiki/:pageId.
  "GET /api/projects/:projectId/wiki": async ({ env, params }) => json(await listWikiPageTree(env, params.projectId)),
  "POST /api/projects/:projectId/wiki": async ({ request, env, access, params }) =>
    json(await createWikiPage(env, access.user, params.projectId, await readJsonObject(request)), 201),
  "GET /api/tasks/:taskId": async ({ env, params }) => json(await getTask(env, params.taskId)),
  "PATCH /api/tasks/:taskId": async ({ request, env, access, params, operationId }) =>
    json(await updateTask(env, params.taskId, await readJsonObject(request), restContext(access, operationId))),
  "GET /api/tasks/:taskId/relatives": async ({ env, params }) => json(await getTaskRelatives(env, params.taskId)),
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
async function handleQueue(batch: MessageBatch<QueuedMessage>, env: Env): Promise<void> {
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
  const writable = await instanceWritableUseCase(instanceStatePorts(env));
  for (const message of batch.messages) {
    if (!writable) {
      // Work the database still holds is redone after read-only ends; the rest waits in the queue.
      const action = readOnlyQueueAction(message.body?.type);
      if (action.ack) message.ack();
      else message.retry({ delaySeconds: action.retryDelaySeconds });
      continue;
    }
    try {
      await handleQueueMessage(env, message.body);
      message.ack();
    } catch (error) {
      if (error instanceof WebhookEventBusyError) {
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
function isDeadLetterQueue(queue: string) {
  return queue.endsWith("-dlq");
}

/** The fields each type needs, checked before it is handled: a message without them fails (and ends in the DLQ). */
const requiredQueueFields: Record<QueuedMessage["type"], string[]> = {
  "github.webhook": ["eventId", "eventName"],
  "generic.task.created": ["projectId"],
  "automation.overdue_scan": ["today"],
  "automation.evaluate": ["projectId", "taskId"],
  "outbox.dispatch": ["id"],
  "recurrence.run": ["recurrenceId", "occurrenceDate"],
};

function checkQueueMessage(body: QueuedMessage) {
  const message = body as unknown as Record<string, unknown>;
  const fields = requiredQueueFields[body?.type];
  if (!fields) return;
  const missing = fields.filter((field) => typeof message[field] !== "string" || !message[field]);
  if (body.type === "automation.evaluate" && typeof body.trigger?.kind !== "string") missing.push("trigger");
  if (body.type === "automation.overdue_scan" && typeof body.after?.id !== "string") missing.push("after");
  if (missing.length) throw new Error(`invalid ${body.type} message: missing ${missing.join(", ")}`);
}

/** A message from another version of the Worker (its type is not one this version handles). */
class UnknownQueueMessage extends Error {
  constructor(type: string) {
    super(`unknown queue message type: ${type}`);
  }
}

async function handleQueueMessage(env: Env, body: QueuedMessage): Promise<void> {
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
      return evaluateQueuedAutomations(env, body);
    case "recurrence.run":
      // The occurrence's run is recorded first: a message handled twice makes one task.
      return runRecurrence(env, body);
    default:
      throw new UnknownQueueMessage(String((body as { type?: unknown }).type));
  }
}

/**
 * A change made in the app (or by a script with Cloudflare Access), or with an API token at /api/cli/: that one is
 * recorded in the task's history as the token's ("api"), under the operation id of its audit entry.
 */
function restContext(access: RequestAccess, operationId: string = crypto.randomUUID()) {
  return {
    actorUserId: access.user.id,
    actorType: access.token ? ("token" as const) : ("user" as const),
    source: access.token ? ("api" as const) : ("ui" as const),
    operationId,
    automationDepth: 0,
  };
}

/** The organizations the user belongs to, each with the user's role there (myRole). */
async function listWorkspaces(env: Env, access: RequestAccess) {
  return listWorkspacesUseCase(access, createProjectReadPorts(env));
}

async function createWorkspace(request: Request, env: Env, user: AccessUser) {
  const body = await readJsonObject<{ name?: unknown }>(request);
  return createWorkspaceUseCase(
    {
      name: body.name,
      ownerUserId: user.id,
    },
    createProjectUseCasePorts(env),
  );
}

async function installPlugin(request: Request, env: Env, workspaceId: string) {
  const body = await readJsonObject<Record<string, unknown>>(request);
  const installed = await installPluginUseCase(
    {
      workspaceId,
      pluginId: body.pluginId ?? body.plugin_id,
      approvedCapabilities: body.approvedCapabilities ?? body.approved_capabilities,
      settings: body.settings,
    },
    createPluginPorts(env),
  );
  return presentInstalledPlugin(installed);
}

async function setPluginEnabled(request: Request, env: Env, workspaceId: string, pluginId: string) {
  const body = await readJsonObject<{ enabled?: unknown }>(request);
  return presentInstalledPlugin(
    await setPluginEnabledUseCase(workspaceId, pluginId, body.enabled, createPluginPorts(env)),
  );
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

/**
 * The signed-in user and the organizations they belong to (empty when they have not been invited yet). With an API
 * token (/api/cli/): only the token's organization, and what the token may do, never its secret or hash.
 */
async function getMe(env: Env, access: RequestAccess) {
  const workspaces = (await listWorkspaces(env, access)).map((workspace) => ({
    id: workspace.id,
    name: workspace.name,
    role: workspace.myRole,
  }));
  const { token } = access;
  if (!token) return { ...access.user, workspaces };
  return {
    ...access.user,
    workspaces,
    token: {
      id: token.tokenId,
      workspaceId: token.workspaceId,
      accessLevel: token.accessLevel,
      projectIds: token.projectIds,
    },
  };
}

/** Changes the signed-in user's own profile (only the name: the email belongs to Cloudflare Access). */
async function updateMe(request: Request, env: Env, access: RequestAccess) {
  // The demo keeps no users (503).
  const ports = requireStored(createUserUseCasePorts(env));
  const { name } = await updateProfileUseCase(access.user.id, await readJsonObject<{ name?: unknown }>(request), ports);
  access.user.name = name;
}

async function createProject(request: Request, env: Env, user: AccessUser, workspaceId: string) {
  const body = await readJsonObject<
    Partial<ProjectJson> & {
      startsOn?: string | null;
      dueOn?: string | null;
      githubRepositoryUrl?: string | null;
      members?: { userId?: unknown; role?: unknown }[];
    }
  >(request);
  const project = await createProjectUseCase(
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
  return presentProject(project);
}

async function updateProject(request: Request, env: Env, projectId: string) {
  const body = await readJsonObject<
    Partial<ProjectJson> & {
      startsOn?: string | null;
      dueOn?: string | null;
      githubRepositoryUrl?: string | null;
    }
  >(request);
  const project = await updateProjectUseCase(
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
  return presentProject(project);
}

/** The full URL to enter in GitHub, on this Worker's own origin. */
function withWebhookUrl<T extends { path: string | null }>(webhook: T, url: URL): T & { url: string | null } {
  return { ...webhook, url: webhook.path ? `${url.origin}${webhook.path}` : null };
}

/** The organization's repositories, but those linked to a project only to people who can open the project. */
async function listGitHubRepositories(env: Env, access: RequestAccess, workspaceId: string) {
  return presentGitHubRepositories(
    await listGitHubRepositoriesUseCase(workspaceId, access, createGitHubRepositoryReadPorts(env)),
  );
}

async function createGitHubRepository(request: Request, env: Env, workspaceId: string) {
  const body = await readJsonObject<Record<string, unknown>>(request);
  const created = await createGitHubRepositoryUseCase(
    {
      workspaceId,
      projectId: body.projectId ?? body.project_id,
      owner: body.owner,
      name: body.name,
      repositoryUrl: body.repositoryUrl ?? body.repository_url,
    },
    createGitHubRepositoryUseCasePorts(env),
  );
  return presentGitHubRepository(created);
}

async function listWebhookEndpoints(env: Env, projectId: string) {
  return presentWebhookEndpoints(await listWebhookEndpointsUseCase(projectId, createWebhookEndpointReadPorts(env)));
}

async function createWebhookEndpoint(request: Request, env: Env, projectId: string) {
  const body = await readJsonObject<Record<string, unknown>>(request);
  const created = await createWebhookEndpointUseCase(
    {
      projectId,
      baseUrl: request.url,
      name: body.name,
      source: body.source,
      defaultPriority: body.defaultPriority ?? body.default_priority,
    },
    createWebhookEndpointUseCasePorts(env),
  );
  return presentWebhookEndpoint(created);
}

async function listNotificationChannels(env: Env, projectId: string) {
  return presentNotificationChannels(
    await listNotificationChannelsUseCase(projectId, createNotificationUseCasePorts(env)),
  );
}

async function createNotificationChannel(request: Request, env: Env, projectId: string) {
  const body = await readJsonObject<Record<string, unknown>>(request);
  const created = await createNotificationChannelUseCase(
    {
      projectId,
      name: body.name,
      channelType: body.channelType ?? body.channel_type,
      targetUrl: body.targetUrl ?? body.target_url,
    },
    createNotificationUseCasePorts(env),
  );
  return presentNotificationChannel(created);
}

/** Sends a notification to the project's channels (the REST twin of the MCP notifications.send tool). */
async function sendNotification(request: Request, env: Env, projectId: string) {
  const body = await readJsonObject<{ title?: unknown; body?: unknown }>(request);
  await notifyProject(env, projectId, { title: body.title, body: body.body, source: "api" });
  return { sent: true };
}

async function listNotifications(request: Request, env: Env, projectId: string) {
  const limit = Number(new URL(request.url).searchParams.get("limit") ?? "30");
  return presentNotifications(
    await listNotificationsUseCase(projectId, createNotificationUseCasePorts(env), limit, cursorFrom(request)),
  );
}

async function listTaskStatuses(env: Env, projectId: string) {
  return presentTaskStatuses(await listTaskStatusesUseCase(projectId, createTaskUseCasePorts(env)));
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
  const status = await createTaskStatusUseCase(
    {
      projectId,
      name: body.name,
      color: typeof body.color === "string" ? body.color : null,
      isDone: statusFlag(body.isDone ?? body.is_done),
      isArchived: statusFlag(body.isArchived ?? body.is_archived),
    },
    createTaskUseCasePorts(env),
  );
  return presentTaskStatus(status);
}

async function updateTaskStatus(request: Request, env: Env, projectId: string, statusId: string) {
  const body = await readJsonObject<Record<string, unknown>>(request);
  const status = await updateTaskStatusUseCase(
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
  return presentTaskStatus(status);
}

async function listAttachments(env: Env, ownerType: AttachmentOwnerType, ownerId: string) {
  return presentAttachments(await listAttachmentsUseCase({ ownerType, ownerId }, createAttachmentUseCasePorts(env)));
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

  const attachment = await uploadAttachmentUseCase(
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
  return presentAttachment(attachment);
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
    const target = await createGitHubWebhookTargetRepository(env).find(integrationId);
    if (!target) return jsonError("invalid_github_signature", 401);
    workspaceId = target.workspaceId;
    secret = target.secret;
  }
  const rawBody = await request.text();
  const signature = request.headers.get("X-Hub-Signature-256");

  if (secret) {
    const verified = await verifyGitHubSignature(rawBody, signature, secret);
    if (!verified) return jsonError("invalid_github_signature", 401);
  } else if (!isDevelopmentMode(env)) {
    // Without a secret anyone could post events: a deployed Worker refuses them until the secret is set.
    return jsonError("github_webhook_secret_not_configured", 503);
  }

  refuseDemoOnDeployedWorker(env);
  let payload: GitHubWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as GitHubWebhookPayload;
  } catch {
    return jsonError("invalid_json", 400);
  }
  // Valid JSON that is not an object (null, a number, a list) is no delivery: refused, not a 500 below.
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return jsonError("invalid_json", 400);
  // Stored with the event: checked, once the signature says GitHub sent them.
  const delivery = parseGitHubDelivery({
    event: request.headers.get("X-GitHub-Event"),
    deliveryId: request.headers.get("X-GitHub-Delivery"),
    action: payload.action,
  });
  const { event: eventName, deliveryId } = delivery;
  const repositoryFullName = payload.repository?.full_name || repositoryFullNameFromPayload(payload);
  const received = await receiveGitHubDeliveryUseCase(
    { deliveryId, eventName, action: delivery.action, workspaceId, repositoryFullName, rawBody, payload },
    gitHubDeliveryPorts(env),
  );

  return {
    accepted: true,
    eventId: received.eventId,
    duplicate: received.duplicate,
    queued: received.queued,
    repositoryFullName,
    projectId: received.projectId,
    signatureVerified: Boolean(secret),
  };
}

/**
 * The GitHub delivery use cases' ports: the queue (none: each event is processed in the request), and the events.
 * A message that could not be queued is logged here; the use case keeps the event for the cron.
 */
function gitHubDeliveryPorts(env: Env): GitHubDeliveryPorts {
  const queue = env.PROJECTFLARE_QUEUE;
  return {
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
    projects: createGitHubLinkedProjectRepository(env),
    webhookEvents: createWebhookEventRepository(env),
    queue: queue
      ? {
          send: async (message) => {
            try {
              await queue.send(message);
            } catch (error) {
              console.error(`github event ${message.eventId} not queued`, error);
              throw error;
            }
          },
        }
      : null,
    processNow: (message) => processGitHubQueueMessage(env, message),
    reportError: (error) => console.error(error),
  };
}

/** A queued GitHub event: processed through the app's task changes, as the event's operation. */
async function processGitHubQueueMessage(env: Env, message: GitHubQueueMessage) {
  await processGitHubEventUseCase(
    message,
    createGitHubSyncPorts(
      env,
      (projectId, input) => notifyProject(env, projectId, input),
      async (taskId, patch) => void (await updateTask(env, taskId, patch, webhookContext(message.eventId))),
      async (input) =>
        (
          await createTaskFrom(
            env,
            input.projectId,
            {
              title: input.title,
              description: input.description,
              status: input.status,
              progress: input.progress,
              source: "github",
              external_url: input.issueUrl,
              github_issue_url: input.issueUrl,
            },
            webhookContext(message.eventId),
          )
        ).id,
    ),
  );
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
    const result = await handleGenericWebhookUseCase(
      {
        endpointOrProjectId: projectId,
        token: bearerTokenFromRequest(request),
        // Read once the token is checked: the body of a sender without a valid token is never parsed.
        payload: () => readJsonObject<Record<string, unknown>>(request),
        idempotencyKey: request.headers.get("idempotency-key"),
        allowProjectUrls: env.GENERIC_WEBHOOK_PROJECT_URLS?.trim() === "true",
      },
      createGenericWebhookPorts(env, (input) =>
        createTaskFrom(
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
    return { ...result, task: presentWebhookTask(result.task) };
  } catch (error) {
    if (error instanceof ApplicationError) return jsonError(error.code, error.status, error.details);
    throw error;
  }
}

/** The task a webhook made, as JSON; a repeat's answer names the task the first request made (id, key, when). */
function presentWebhookTask(task: Task | TaskReceipt) {
  if ("projectId" in task) return presentTask(task);
  return task.createdAt === undefined
    ? { id: task.id }
    : { id: task.id, task_key: task.taskKey ?? null, created_at: task.createdAt };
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
