import { handleGenericWebhookUseCase } from "@projectflare/core/application/usecases/handle-generic-webhook";
import {
  getAttachmentContentUseCase,
  listAttachmentsUseCase,
  uploadAttachmentUseCase,
} from "@projectflare/core/application/usecases/manage-attachments";
import {
  createGitHubRepositoryUseCase,
  listGitHubRepositoriesUseCase,
} from "@projectflare/core/application/usecases/manage-github-repositories";
import {
  createNotificationChannelUseCase,
  listNotificationChannelsUseCase,
  listNotificationsUseCase,
  markNotificationReadUseCase,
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
  listWebhookEndpointsUseCase,
} from "@projectflare/core/application/usecases/manage-webhook-endpoints";
import { processGitHubWebhookUseCase } from "@projectflare/core/application/usecases/process-github-webhook";
import type { AttachmentOwnerType } from "@projectflare/core/domain/attachment";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { type GitHubWebhookPayload, repositoryFullNameFromPayload } from "@projectflare/core/domain/github";
import type { NotificationChannel } from "@projectflare/core/domain/notification";
import type { PluginCapability } from "@projectflare/core/domain/plugin";
import type { Project, Workspace } from "@projectflare/core/domain/project";
import { verifyGitHubSignature } from "@projectflare/core/domain/security";
import type { GitHubQueueMessage, ProjectFlareQueueMessage } from "@projectflare/core/ports/queue";
import { evaluateAutomations, runOverdueAutomations } from "../automation/automation-runner";
import { routeHistory } from "./history-routes";
import { routeInbox } from "./inbox-routes";
import { createAttachmentUseCasePorts } from "../../infrastructure/database/repositories/attachment-repository";
import { createGenericWebhookPorts } from "../../infrastructure/database/repositories/generic-webhook-adapter";
import { createGitHubRepositoryUseCasePorts } from "../../infrastructure/database/repositories/github-repository";
import { createGitHubSyncPorts } from "../../infrastructure/database/repositories/github-sync-adapter";
import { createNotificationUseCasePorts } from "../../infrastructure/database/repositories/notification-repository";
import { createProjectUseCasePorts } from "../../infrastructure/database/repositories/project-repository";
import { createTaskUseCasePorts } from "../../infrastructure/database/repositories/task-repository";
import { createUserUseCasePorts } from "../../infrastructure/database/repositories/user-repository";
import { createWebhookEndpointUseCasePorts } from "../../infrastructure/database/repositories/webhook-endpoint-repository";
import { type Env, isDevelopmentMode } from "../../infrastructure/cloudflare/env";
import { getOrCreateAccessUser } from "../../infrastructure/cloudflare/identity/access-user";
import { missingAssetsPage } from "../ui/missing-assets";
import { authorizeApiRoute, createRequestAccess, isPublicApiRoute, type RequestAccess } from "./access-control";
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
  listTaskDependencies,
  listTasks,
  listWorkspaceTasks,
  listWikiPages,
  listWikiRevisions,
  notifyProject,
  restoreWikiRevision,
  updateTask,
  updateWikiPage,
} from "./actions";
import { handleMcpRequest } from "../mcp/mcp-route";
import { healthResponse } from "./health";
import { routeMembers } from "./member-routes";
import { routeTokens } from "./token-routes";
import { htmlResponse, json, jsonError } from "./responses";
import {
  findProjectIdForGitHubRepository,
  listGitHubEvents,
  recordQueuedGitHubEvent,
} from "../../infrastructure/database/repositories/lookups";
import { hasDatabase, withDatabase } from "../../infrastructure/database/database";

export default {
  /** Each entry point gets its own database connection (for Postgres), closed when it is done. */
  fetch(request: Request, env: Env): Promise<Response> {
    return withDatabase(env, (scoped) => handleFetch(request, scoped));
  },

  queue(batch: MessageBatch<ProjectFlareQueueMessage>, env: Env): Promise<void> {
    return withDatabase(env, (scoped) => handleQueue(batch, scoped));
  },

  /** Cron (wrangler.toml [triggers]): rules on overdue tasks. */
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(withDatabase(env, (scoped) => runOverdueAutomations(scoped)));
  },
};

async function handleFetch(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  try {
    if (path === "/mcp") return handleMcpRequest(request, env);
    if (!path.startsWith("/api/")) {
      if (env.ASSETS) return env.ASSETS.fetch(request);
      // Without the built app (ASSETS), the page says how to build it.
      if (path === "/") return htmlResponse(missingAssetsPage(), 503);
    }
    if (path === "/api/health") return healthResponse(env);
    const access = isPublicApiRoute(request.method, path)
      ? null
      : createRequestAccess(env, await getOrCreateAccessUser(request, env));
    if (access) await authorizeApiRoute(request.method, path, access);
    if (path === "/api/me") {
      if (request.method === "PATCH") await updateMe(request, env, access as RequestAccess);
      return json(await getMe(env, access as RequestAccess));
    }
    const memberRoute = access && (await routeMembers(request, env, path, access));
    if (memberRoute) return memberRoute;
    const tokenRoute = access && (await routeTokens(request, env, path, access));
    if (tokenRoute) return tokenRoute;
    const historyRoute = access && (await routeHistory(request, env, path, access));
    if (historyRoute) return historyRoute;
    const inboxRoute = access && (await routeInbox(request, env, path, access));
    if (inboxRoute) return inboxRoute;
    if (path === "/api/plugins/catalog" && request.method === "GET") {
      return json(await listPluginCatalogUseCase(createPluginPorts(env)));
    }
    if (path === "/api/workspaces") {
      if (request.method === "GET") return json(await listWorkspaces(env, access as RequestAccess));
      if (request.method === "POST") return json(await createWorkspace(request, env), 201);
    }
    if (path.match(/^\/api\/workspaces\/[^/]+\/plugins$/)) {
      const workspaceId = path.split("/")[3];
      if (request.method === "GET") return json(await listInstalledPluginsUseCase(workspaceId, createPluginPorts(env)));
      if (request.method === "POST") return json(await installPlugin(request, env, workspaceId), 201);
    }
    if (path.match(/^\/api\/workspaces\/[^/]+\/plugins\/[^/]+$/) && request.method === "PATCH") {
      const [, , , workspaceId, , pluginId] = path.split("/");
      return json(await setPluginEnabled(request, env, workspaceId, decodeURIComponent(pluginId)));
    }
    if (path.match(/^\/api\/workspaces\/[^/]+\/plugins\/[^/]+\/routes\/[^/]+$/)) {
      const [, , , workspaceId, , pluginId, , routeName] = path.split("/");
      return json(
        await invokePluginRoute(request, env, workspaceId, decodeURIComponent(pluginId), decodeURIComponent(routeName)),
      );
    }
    if (path.match(/^\/api\/workspaces\/[^/]+\/projects$/)) {
      const workspaceId = path.split("/")[3];
      if (request.method === "GET") return json(await listProjects(env, access as RequestAccess, workspaceId));
      if (request.method === "POST") return json(await createProject(request, env, workspaceId), 201);
    }
    if (path.match(/^\/api\/workspaces\/[^/]+\/tasks$/) && request.method === "GET") {
      return json(await listWorkspaceTasks(request, env, access as RequestAccess, path.split("/")[3]));
    }
    if (path.match(/^\/api\/workspaces\/[^/]+\/github\/repositories$/)) {
      const workspaceId = path.split("/")[3];
      if (request.method === "GET") return json(await listGitHubRepositories(env, workspaceId));
      if (request.method === "POST") return json(await createGitHubRepository(request, env, workspaceId), 201);
    }
    if (path === "/api/projects") return json(await listProjects(env, access as RequestAccess));
    if (path.match(/^\/api\/projects\/[^/]+$/)) {
      const projectId = path.split("/")[3];
      if (request.method === "GET") return json(await getProject(env, access as RequestAccess, projectId));
      if (request.method === "PATCH") return json(await updateProject(request, env, projectId));
    }
    if (path.match(/^\/api\/projects\/[^/]+\/github\/events$/) && request.method === "GET") {
      const projectId = path.split("/")[3];
      return json(await listGitHubEvents(env, projectId));
    }
    if (path.match(/^\/api\/projects\/[^/]+\/webhook-endpoints$/)) {
      const projectId = path.split("/")[3];
      if (request.method === "GET") return json(await listWebhookEndpoints(env, projectId));
      if (request.method === "POST") return json(await createWebhookEndpoint(request, env, projectId), 201);
    }
    if (path.match(/^\/api\/projects\/[^/]+\/notification-channels$/)) {
      const projectId = path.split("/")[3];
      if (request.method === "GET") return json(await listNotificationChannels(env, projectId));
      if (request.method === "POST") return json(await createNotificationChannel(request, env, projectId), 201);
    }
    if (path.match(/^\/api\/projects\/[^/]+\/notifications$/)) {
      const projectId = path.split("/")[3];
      if (request.method === "GET") return json(await listNotifications(request, env, projectId));
      if (request.method === "POST") return json(await sendNotification(request, env, projectId), 202);
    }
    if (path.match(/^\/api\/projects\/[^/]+\/tasks$/)) {
      const projectId = path.split("/")[3];
      if (request.method === "GET") return json(await listTasks(env, projectId));
      if (request.method === "POST")
        return json(await createTask(env, projectId, await request.json(), restContext(access as RequestAccess)), 201);
    }
    if (path.match(/^\/api\/projects\/[^/]+\/statuses$/)) {
      const projectId = path.split("/")[3];
      if (request.method === "GET") return json(await listTaskStatuses(env, projectId));
      if (request.method === "POST") return json(await createTaskStatus(request, env, projectId), 201);
    }
    if (path.match(/^\/api\/projects\/[^/]+\/statuses\/[^/]+$/) && request.method === "PATCH") {
      const [, , , projectId, , statusId] = path.split("/");
      return json(await updateTaskStatus(request, env, projectId, decodeURIComponent(statusId)));
    }
    if (path.match(/^\/api\/projects\/[^/]+\/dependencies$/) && request.method === "GET") {
      const projectId = path.split("/")[3];
      return json(await listProjectDependencies(env, projectId));
    }
    if (path.match(/^\/api\/projects\/[^/]+\/wiki$/)) {
      const projectId = path.split("/")[3];
      if (request.method === "GET") return json(await listWikiPages(env, projectId));
      if (request.method === "POST")
        return json(await createWikiPage(env, (access as RequestAccess).user, projectId, await request.json()), 201);
    }
    if (path.match(/^\/api\/tasks\/[^/]+$/) && request.method === "PATCH") {
      const taskId = path.split("/")[3];
      return json(await updateTask(env, taskId, await request.json(), restContext(access as RequestAccess)));
    }
    if (path.match(/^\/api\/tasks\/[^/]+\/dependencies$/)) {
      const taskId = path.split("/")[3];
      if (request.method === "GET") return json(await listTaskDependencies(env, taskId));
      if (request.method === "POST") return json(await createTaskDependency(env, taskId, await request.json()), 201);
    }
    if (path.match(/^\/api\/tasks\/[^/]+\/comments$/)) {
      const taskId = path.split("/")[3];
      if (request.method === "GET") return json(await listTaskComments(env, taskId, commentPageFrom(request)));
      if (request.method === "POST")
        return json(await createTaskComment(env, (access as RequestAccess).user, taskId, await request.json()), 201);
    }
    if (path.match(/^\/api\/tasks\/[^/]+\/attachments$/)) {
      const taskId = path.split("/")[3];
      if (request.method === "GET") return json(await listAttachments(env, "task", taskId));
      if (request.method === "POST") return json(await uploadAttachment(request, env, "task", taskId), 201);
    }
    if (path.match(/^\/api\/wiki\/[^/]+$/)) {
      const pageId = path.split("/")[3];
      if (request.method === "GET") return json(await getWikiPage(env, pageId));
      if (request.method === "PATCH")
        return json(await updateWikiPage(env, (access as RequestAccess).user, pageId, await request.json()));
    }
    if (path.match(/^\/api\/wiki\/[^/]+\/revisions\/[^/]+$/) && request.method === "GET") {
      const [, , , pageId, , revisionId] = path.split("/");
      return json(await getWikiRevision(env, pageId, decodeURIComponent(revisionId)));
    }
    if (path.match(/^\/api\/wiki\/[^/]+\/revisions\/[^/]+\/restore$/) && request.method === "POST") {
      const [, , , pageId, , revisionId] = path.split("/");
      const body = await request.json().catch(() => ({}));
      const user = (access as RequestAccess).user;
      return json(await restoreWikiRevision(env, user, pageId, decodeURIComponent(revisionId), body));
    }
    if (path.match(/^\/api\/wiki\/[^/]+\/revisions$/) && request.method === "GET") {
      const pageId = path.split("/")[3];
      return json(await listWikiRevisions(env, pageId));
    }
    if (path.match(/^\/api\/wiki\/[^/]+\/attachments$/)) {
      const pageId = path.split("/")[3];
      if (request.method === "GET") return json(await listAttachments(env, "wiki_page", pageId));
      if (request.method === "POST") return json(await uploadAttachment(request, env, "wiki_page", pageId), 201);
    }
    if (path.match(/^\/api\/attachments\/[^/]+\/content$/) && request.method === "GET") {
      const attachmentId = path.split("/")[3];
      return attachmentContent(env, attachmentId);
    }
    if (path.match(/^\/api\/notifications\/[^/]+$/) && request.method === "PATCH") {
      const notificationId = path.split("/")[3];
      return json(await markNotificationRead(env, notificationId));
    }
    if (path === "/api/github/webhook" && request.method === "POST") {
      return json(await handleGitHubWebhook(request, env), 202);
    }
    if (path.match(/^\/api\/webhooks\/generic\/[^/]+$/) && request.method === "POST") {
      const projectId = path.split("/")[4];
      return json(await handleGenericWebhook(request, env, projectId), 202);
    }

    return json({ error: "not_found" }, 404);
  } catch (error) {
    if (error instanceof ApplicationError) return jsonError(error.code, error.status, error.details);
    console.error(error);
    return json({ error: "internal_error", message: error instanceof Error ? error.message : "Unknown error" }, 500);
  }
}

async function handleQueue(batch: MessageBatch<ProjectFlareQueueMessage>, env: Env): Promise<void> {
  for (const message of batch.messages) {
    if (message.body.type === "github.webhook") {
      await processGitHubQueueMessage(env, message.body);
    } else if (message.body.type === "generic.task.created") {
      await notifyProject(env, message.body.projectId, {
        title: "Webhook task created",
        body: `A ${message.body.source || "generic"} webhook created a task.`,
        source: "generic_webhook",
      });
    } else if (message.body.type === "automation.evaluate") {
      try {
        await evaluateAutomations(env, message.body);
      } catch (error) {
        // Finished runs are recorded, so a retry only re-runs the failed rules.
        console.error(error);
        message.retry({ delaySeconds: Math.min(300, 15 * 2 ** message.attempts) });
        continue;
      }
    }
    message.ack();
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
  const workspaces = await listWorkspacesUseCase(createProjectUseCasePorts(env));
  if (!hasDatabase(env) || !workspaces.length)
    return demoWorkspaces().map((workspace) => ({ ...workspace, my_role: "owner" }));
  const withRoles = await Promise.all(
    workspaces.map(async (workspace) => ({ ...workspace, my_role: await access.workspaceRole(workspace.id) })),
  );
  return withRoles.filter((workspace) => workspace.my_role);
}

async function createWorkspace(request: Request, env: Env) {
  const user = await getOrCreateAccessUser(request, env);
  const body = await request.json<Partial<Workspace>>();
  return createWorkspaceUseCase(
    {
      name: body.name,
      ownerUserId: user.id,
    },
    createProjectUseCasePorts(env),
  );
}

async function installPlugin(request: Request, env: Env, workspaceId: string) {
  const body = await request.json<{
    pluginId?: string;
    plugin_id?: string;
    approvedCapabilities?: string[];
    approved_capabilities?: string[];
    settings?: Record<string, unknown> | null;
  }>();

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
  const body = await request.json<{ enabled?: boolean }>();
  return setPluginEnabledUseCase(workspaceId, pluginId, body.enabled !== false, createPluginPorts(env));
}

async function invokePluginRoute(request: Request, env: Env, workspaceId: string, pluginId: string, routeName: string) {
  const input =
    request.method === "POST" && request.headers.get("content-type")?.includes("application/json")
      ? await request.json<Record<string, unknown>>()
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
    await request.json<{ name?: unknown }>(),
    createUserUseCasePorts(env),
  );
  access.user.name = name;
}

async function createProject(request: Request, env: Env, workspaceId: string) {
  const user = await getOrCreateAccessUser(request, env);
  const body = await request.json<
    Partial<Project> & {
      startsOn?: string | null;
      dueOn?: string | null;
      githubRepositoryUrl?: string | null;
      members?: { userId?: unknown; role?: unknown }[];
    }
  >();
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
  const body = await request.json<
    Partial<Project> & {
      startsOn?: string | null;
      dueOn?: string | null;
      githubRepositoryUrl?: string | null;
    }
  >();
  return updateProjectUseCase(
    projectId,
    {
      name: body.name,
      slug: body.slug,
      key: body.key,
      description: body.description,
      status: body.status,
      startsOn: body.startsOn ?? body.starts_on,
      dueOn: body.dueOn ?? body.due_on,
      githubRepositoryUrl: body.githubRepositoryUrl ?? body.github_repository_url,
    },
    createProjectUseCasePorts(env),
  );
}

async function listGitHubRepositories(env: Env, workspaceId: string) {
  const repositories = await listGitHubRepositoriesUseCase(workspaceId, createGitHubRepositoryUseCasePorts(env));
  return repositories.length ? repositories : demoGitHubRepositories(workspaceId);
}

async function createGitHubRepository(request: Request, env: Env, workspaceId: string) {
  const body = await request.json<{
    projectId?: string | null;
    project_id?: string | null;
    owner?: string | null;
    name?: string | null;
    repositoryUrl?: string | null;
    repository_url?: string | null;
  }>();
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
  return endpoints.length ? endpoints : demoWebhookEndpoints(projectId);
}

async function createWebhookEndpoint(request: Request, env: Env, projectId: string) {
  const body = await request.json<{
    name?: string | null;
    defaultPriority?: string | null;
    default_priority?: string | null;
    source?: string | null;
  }>();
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
  const body = await request.json<
    Partial<NotificationChannel> & { channelType?: string | null; targetUrl?: string | null }
  >();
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
  const body = await request.json<{ title?: unknown; body?: unknown }>();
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

async function markNotificationRead(env: Env, notificationId: string) {
  return markNotificationReadUseCase(notificationId, createNotificationUseCasePorts(env));
}

async function listTaskStatuses(env: Env, projectId: string) {
  return listTaskStatusesUseCase(projectId, createTaskUseCasePorts(env));
}

async function createTaskStatus(request: Request, env: Env, projectId: string) {
  const body = await request.json<{
    name?: string | null;
    color?: string | null;
    isDone?: boolean | null;
    isArchived?: boolean | null;
    is_done?: boolean | null;
    is_archived?: boolean | null;
  }>();
  return createTaskStatusUseCase(
    {
      projectId,
      name: body.name,
      color: body.color,
      isDone: body.isDone ?? body.is_done,
      isArchived: body.isArchived ?? body.is_archived,
    },
    createTaskUseCasePorts(env),
  );
}

async function updateTaskStatus(request: Request, env: Env, projectId: string, statusId: string) {
  const body = await request.json<{
    name?: string | null;
    color?: string | null;
    position?: number | null;
    isDone?: boolean | null;
    isArchived?: boolean | null;
    is_done?: boolean | null;
    is_archived?: boolean | null;
  }>();
  return updateTaskStatusUseCase(
    {
      projectId,
      statusId,
      name: body.name,
      color: body.color,
      position: body.position,
      isDone: body.isDone ?? body.is_done,
      isArchived: body.isArchived ?? body.is_archived,
    },
    createTaskUseCasePorts(env),
  );
}

async function listAttachments(env: Env, ownerType: AttachmentOwnerType, ownerId: string) {
  return listAttachmentsUseCase({ ownerType, ownerId }, createAttachmentUseCasePorts(env));
}

async function uploadAttachment(request: Request, env: Env, ownerType: AttachmentOwnerType, ownerId: string) {
  const user = await getOrCreateAccessUser(request, env);
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApplicationError("attachment_file_required", 400);

  return uploadAttachmentUseCase(
    {
      ownerType,
      ownerId,
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      byteSize: file.size,
      body: await file.arrayBuffer(),
      createdByUserId: user.id,
    },
    createAttachmentUseCasePorts(env),
  );
}

async function attachmentContent(env: Env, attachmentId: string) {
  const content = await getAttachmentContentUseCase(attachmentId, createAttachmentUseCasePorts(env));
  return new Response(content.body, {
    headers: {
      "content-type": content.contentType,
      "content-length": String(content.byteSize),
      "cache-control": "private, max-age=31536000, immutable",
      "content-disposition": `inline; filename="${content.attachment.filename.replaceAll('"', "")}"`,
    },
  });
}

async function handleGitHubWebhook(request: Request, env: Env) {
  const rawBody = await request.text();
  const eventName = request.headers.get("X-GitHub-Event") || "unknown";
  const deliveryId = request.headers.get("X-GitHub-Delivery");
  const signature = request.headers.get("X-Hub-Signature-256");

  if (env.GITHUB_WEBHOOK_SECRET) {
    const verified = await verifyGitHubSignature(rawBody, signature, env.GITHUB_WEBHOOK_SECRET);
    if (!verified) return jsonError("invalid_github_signature", 401);
  } else if (!isDevelopmentMode(env)) {
    // Without a secret anyone could post events: a deployed Worker refuses them until the secret is set.
    return jsonError("github_webhook_secret_not_configured", 503);
  }

  let payload: GitHubWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as GitHubWebhookPayload;
  } catch {
    return jsonError("invalid_json", 400);
  }
  const repositoryFullName = payload.repository?.full_name || repositoryFullNameFromPayload(payload);
  const projectId =
    hasDatabase(env) && repositoryFullName ? await findProjectIdForGitHubRepository(env, repositoryFullName) : null;
  const eventId = crypto.randomUUID();

  await recordQueuedGitHubEvent(env, {
    id: eventId,
    projectId,
    eventType: `${eventName}.${payload.action || "received"}`,
    payload: rawBody,
  });

  const message: GitHubQueueMessage = {
    type: "github.webhook",
    eventId,
    deliveryId,
    eventName,
    action: payload.action || null,
    repositoryFullName,
    payload,
  };

  if (env.PROJECTFLARE_QUEUE) {
    await env.PROJECTFLARE_QUEUE.send(message);
  } else {
    await processGitHubQueueMessage(env, message);
  }

  return {
    accepted: true,
    eventId,
    queued: Boolean(env.PROJECTFLARE_QUEUE),
    repositoryFullName,
    projectId,
    signatureVerified: Boolean(env.GITHUB_WEBHOOK_SECRET),
  };
}

async function processGitHubQueueMessage(env: Env, message: GitHubQueueMessage) {
  await processGitHubWebhookUseCase(
    {
      eventId: message.eventId,
      eventName: message.eventName,
      repositoryFullName: message.repositoryFullName,
      payload: message.payload,
    },
    createGitHubSyncPorts(env, (projectId, input) => notifyProject(env, projectId, input)),
  );
}

async function handleGenericWebhook(request: Request, env: Env, projectId: string) {
  const payload = await request.json<Record<string, unknown>>();

  try {
    return await handleGenericWebhookUseCase(
      {
        endpointOrProjectId: projectId,
        token: bearerTokenFromRequest(request),
        payload,
      },
      createGenericWebhookPorts(env, (projectId, input) => notifyProject(env, projectId, input)),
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
