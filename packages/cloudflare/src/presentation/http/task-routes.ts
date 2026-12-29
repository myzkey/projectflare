import { taskCursorHeader } from "@projectflare/core/domain/task-changes";
import {
  createTask,
  createTaskComment,
  createTaskDependency,
  getTask,
  getTaskRelatives,
  listProjectDependencies,
  listTaskChanges,
  listTaskComments,
  listTaskDependencies,
  listTasks,
  listTaskTimeline,
  listWorkspaceTasks,
  projectTaskFigures,
  updateTask,
  updateTaskComment,
  updateTasks,
} from "../actions";
import type { RequestAccess } from "./access-control";
import type { RouteHandlers } from "./api-route";
import { readJsonObject } from "./request-body";
import { json } from "./responses";

/** Tasks, their relatives, dependencies, comments and timeline, and the task lists across an organization. */
export const taskRoutes = {
  "GET /api/workspaces/:workspaceId/tasks": async ({ request, env, access, params }) =>
    json(await listWorkspaceTasks(request, env, access, params.workspaceId)),
  "GET /api/workspaces/:workspaceId/task-figures": async ({ request, env, access, params }) =>
    json(await projectTaskFigures(request, env, access, params.workspaceId)),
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
  // `?fields=edges`: only the two tasks of each dependency, without their titles or the time (the app's chart).
  "GET /api/projects/:projectId/dependencies": async ({ env, url, params }) =>
    json(
      await listProjectDependencies(
        env,
        params.projectId,
        url.searchParams.get("fields") === "edges" ? "edges" : "all",
      ),
    ),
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
  "GET /api/tasks/:taskId/timeline": async ({ env, url, params }) =>
    json(await listTaskTimeline(env, params.taskId, Number(url.searchParams.get("limit")))),
  "POST /api/tasks/:taskId/comments": async ({ request, env, access, params }) =>
    json(await createTaskComment(env, access.user, params.taskId, await readJsonObject(request)), 201),
  "PATCH /api/tasks/:taskId/comments/:commentId": async ({ request, env, access, params }) =>
    json(await updateTaskComment(env, access.user, params.taskId, params.commentId, await readJsonObject(request))),
} satisfies RouteHandlers;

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

/** `?limit=` and the cursor of a page of comments. */
function commentPageFrom(request: Request) {
  return { limit: Number(new URL(request.url).searchParams.get("limit") ?? "20"), before: cursorFrom(request) };
}

/** `?before=<created_at>&beforeId=<id>` asks for items older than that one (newest first). */
export function cursorFrom(request: Request) {
  const params = new URL(request.url).searchParams;
  const createdAt = params.get("before");
  const id = params.get("beforeId");
  return createdAt && id ? { createdAt, id } : null;
}
