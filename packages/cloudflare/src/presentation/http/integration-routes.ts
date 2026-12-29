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
import {
  createWebhookEndpointUseCase,
  deleteWebhookEndpointUseCase,
  listWebhookEndpointsUseCase,
} from "@projectflare/core/application/usecases/manage-webhook-endpoints";
import {
  listGitHubEventsUseCase,
  listWebhookEventsUseCase,
  retryWebhookEventUseCase,
} from "@projectflare/core/application/usecases/webhook-events";
import {
  createGitHubRepositoryReadPorts,
  createGitHubRepositoryUseCasePorts,
  createGitHubWebhookSecretPorts,
  createNotificationUseCasePorts,
  createPluginPorts,
  createWebhookEndpointReadPorts,
  createWebhookEndpointUseCasePorts,
  createWebhookEventRepository,
  refuseDemoOnDeployedWorker,
} from "../../infrastructure/adapters";
import type { Env } from "../../infrastructure/cloudflare/env";
import { notifyProject } from "../actions";
import { presentGitHubRepositories, presentGitHubRepository } from "../github-repository-presenter";
import {
  presentNotificationChannel,
  presentNotificationChannels,
  presentNotifications,
} from "../notification-presenter";
import { presentInstalledPlugin, presentInstalledPlugins } from "../plugin-presenter";
import {
  presentGitHubEventSummaries,
  presentWebhookEndpoint,
  presentWebhookEndpoints,
  presentWebhookEventSummaries,
} from "../webhook-presenter";
import type { RequestAccess } from "./access-control";
import type { RouteHandlers } from "./api-route";
import { readJsonObject } from "./request-body";
import { requireStored } from "./request-guards";
import { json, jsonError } from "./responses";
import { cursorFrom } from "./task-routes";
import { gitHubDeliveryPorts } from "./webhook-intake";

/** Plugins, GitHub repositories and webhook, webhook endpoints and events, notification channels and notifications. */
export const integrationRoutes = {
  "GET /api/plugins/catalog": async ({ env }) => json(await listPluginCatalogUseCase(createPluginPorts(env))),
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
} satisfies RouteHandlers;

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
