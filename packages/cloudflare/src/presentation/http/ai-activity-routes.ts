import {
  deleteAiSessionUseCase,
  deleteAllAiSessionsUseCase,
  deleteMyAiSessionsUseCase,
} from "@projectflare/core/application/usecases/delete-ai-activity";
import {
  readAiActivitySettingsUseCase,
  updateAiActivitySettingsUseCase,
} from "@projectflare/core/application/usecases/manage-ai-activity-settings";
import {
  listAiActivitiesUseCase,
  listAiSessionsUseCase,
} from "@projectflare/core/application/usecases/read-ai-activity";
import type { AiActivity, AiActivitySettings, AiLinkedTask, AiSession } from "@projectflare/core/domain/ai-activity";
import {
  linkAiActivityTaskUseCase,
  linkedTasksUseCase,
  taskAiActivitiesUseCase,
  unlinkAiActivityTaskUseCase,
} from "@projectflare/core/application/usecases/link-ai-activity";
import {
  createAiActivityLinkPorts,
  createAiActivityPublishPorts,
  createAiActivitySettingsPorts,
} from "../../infrastructure/adapters";
import type { RouteHandlers } from "./api-route";
import { readJsonObject } from "./request-body";
import { json } from "./responses";

/** How HTTP shows a project's AI Activity sharing. */
const presentSettings = (settings: AiActivitySettings) => ({
  project_id: settings.projectId,
  enabled: settings.enabled,
  updated_by_user_id: settings.updatedByUserId,
  updated_at: settings.updatedAt,
});

/** A session as the page reads it: the client's own id stays with the client. */
const presentSession = (session: AiSession) => ({
  id: session.id,
  project_id: session.projectId,
  actor_user_id: session.actorUserId,
  tool: session.tool,
  title: session.title,
  state: session.reportedState,
  started_at: session.startedAt,
  last_seen_at: session.lastSeenAt,
  ended_at: session.endedAt,
});

const presentLinkedTask = (task: AiLinkedTask) => ({ id: task.id, number: task.number, title: task.title });

/** An activity, with the tasks linked to it when the answer lists them. */
const presentActivity = (activity: AiActivity, tasks?: AiLinkedTask[]) => ({
  ...(tasks ? { tasks: tasks.map(presentLinkedTask) } : {}),
  id: activity.id,
  session_id: activity.sessionId,
  kind: activity.kind,
  title: activity.title,
  summary: activity.summary,
  outcome: activity.outcome,
  started_at: activity.startedAt,
  ended_at: activity.endedAt,
});

/**
 * AI Activity (docs/ai-activity.md):
 *   GET /api/projects/:id/ai-activity/sessions                  ?userId&state&tool&from&to&limit&cursor: its members
 *   GET /api/projects/:id/ai-activity/sessions/:sid/activities  ?limit&cursor; 404 unless the session is the project's
 *   GET /api/projects/:id/ai-activity/settings     { projectId, enabled, updatedByUserId, updatedAt }: its members
 *   PUT /api/projects/:id/ai-activity/settings     { enabled }: its admins; audited (route-audit.ts)
 *   DELETE /api/projects/:id/ai-activity/sessions/:sid  { deleted }: one's own session, or any for its admins
 *   DELETE /api/projects/:id/ai-activity/mine           { deleted }: all of one's own sessions there
 *   DELETE /api/projects/:id/ai-activity/sessions       { deleted }: everyone's, its admins
 * The deletions are audited (route-audit.ts) and take the sessions' activities with them.
 *   PUT    /api/projects/:id/ai-activity/activities/:aid/tasks/:taskId  { linked }: its editors link a task of it
 *   DELETE /api/projects/:id/ai-activity/activities/:aid/tasks/:taskId  204: and remove the link
 *   GET    /api/tasks/:taskId/ai-activities  { items: [{ ...activity, session }] }: who reads the task
 */
export const aiActivityRoutes = {
  "GET /api/projects/:projectId/ai-activity/settings": async ({ env, params }) =>
    json(presentSettings(await readAiActivitySettingsUseCase(params.projectId, createAiActivitySettingsPorts(env)))),
  "PUT /api/projects/:projectId/ai-activity/settings": async ({ request, env, access, params }) => {
    const body = await readJsonObject<Record<string, unknown>>(request);
    const settings = await updateAiActivitySettingsUseCase(
      { projectId: params.projectId, enabled: body.enabled, actorUserId: access.user.id },
      createAiActivitySettingsPorts(env),
    );
    return json(presentSettings(settings));
  },
  "GET /api/projects/:projectId/ai-activity/sessions": async ({ env, url, params }) => {
    const page = await listAiSessionsUseCase(
      params.projectId,
      Object.fromEntries(url.searchParams),
      createAiActivityPublishPorts(env),
    );
    return json({ ...page, items: page.items.map(presentSession) });
  },
  "GET /api/projects/:projectId/ai-activity/sessions/:sessionId/activities": async ({ env, url, params }) => {
    const { session, page } = await listAiActivitiesUseCase(
      {
        projectId: params.projectId,
        sessionId: params.sessionId,
        limit: url.searchParams.get("limit"),
        cursor: url.searchParams.get("cursor"),
      },
      createAiActivityPublishPorts(env),
    );
    const tasks = await linkedTasksUseCase(
      page.items.map((activity) => activity.id),
      createAiActivityLinkPorts(env),
    );
    return json({
      session: presentSession(session),
      ...page,
      items: page.items.map((activity) => presentActivity(activity, tasks.get(activity.id) ?? [])),
    });
  },
  "DELETE /api/projects/:projectId/ai-activity/sessions/:sessionId": async ({ env, access, params }) =>
    json(
      await deleteAiSessionUseCase(
        { projectId: params.projectId, sessionId: params.sessionId, actor: access },
        createAiActivityPublishPorts(env),
      ),
    ),
  "DELETE /api/projects/:projectId/ai-activity/mine": async ({ env, access, params }) =>
    json(
      await deleteMyAiSessionsUseCase(
        { projectId: params.projectId, actorUserId: access.user.id },
        createAiActivityPublishPorts(env),
      ),
    ),
  "DELETE /api/projects/:projectId/ai-activity/sessions": async ({ env, params }) =>
    json(await deleteAllAiSessionsUseCase({ projectId: params.projectId }, createAiActivityPublishPorts(env))),
  "PUT /api/projects/:projectId/ai-activity/activities/:activityId/tasks/:taskId": async ({ env, access, params }) =>
    json(
      await linkAiActivityTaskUseCase(
        {
          projectId: params.projectId,
          activityId: params.activityId,
          taskId: params.taskId,
          actorUserId: access.user.id,
        },
        createAiActivityLinkPorts(env),
      ),
    ),
  "DELETE /api/projects/:projectId/ai-activity/activities/:activityId/tasks/:taskId": async ({ env, params }) => {
    await unlinkAiActivityTaskUseCase(
      { projectId: params.projectId, activityId: params.activityId, taskId: params.taskId },
      createAiActivityLinkPorts(env),
    );
    return new Response(null, { status: 204 });
  },
  "GET /api/tasks/:taskId/ai-activities": async ({ env, params }) => {
    const found = await taskAiActivitiesUseCase(params.taskId, createAiActivityLinkPorts(env));
    return json({
      items: found.map(({ activity, session }) => ({ ...presentActivity(activity), session: presentSession(session) })),
    });
  },
} satisfies RouteHandlers;
