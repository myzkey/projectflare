import { currentProjectMemberIdsUseCase } from "@projectflare/core/application/usecases/manage-members";
import {
  createTaskDependencyUseCase,
  listTaskCommentsUseCase,
  reactToTaskCommentUseCase,
  updateTaskCommentUseCase,
} from "@projectflare/core/application/usecases/manage-task-collaboration";
import {
  getTaskRelativesUseCase,
  listProjectTaskChangesUseCase,
  listProjectTasksUseCase,
  listWorkspaceTasksUseCase,
  projectTaskFiguresUseCase,
} from "@projectflare/core/application/usecases/manage-tasks";
import { bulkUpdateTasksUseCase } from "@projectflare/core/application/usecases/task-flow";
import { taskTimelineUseCase } from "@projectflare/core/application/usecases/task-history";
import type { Task } from "@projectflare/core/domain/task";
import type { Cursor } from "@projectflare/core/ports/pagination";
import { taskCursorHeader } from "@projectflare/core/domain/task-changes";
import type { ChangeContext } from "@projectflare/core/domain/task-history";
import {
  createBulkTaskUpdatePorts,
  createMemberUseCasePorts,
  createTaskCollaborationUseCasePorts,
  createTaskUseCasePorts,
  createTaskTimelinePorts,
} from "../../infrastructure/adapters";
import { limitParam, pageParams } from "./paging";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { AccessUser } from "../../infrastructure/cloudflare/identity/access-user";
import {
  createTask,
  createTaskComment,
  getTask,
  listProjectDependencies,
  listProjects,
  listTaskDependencies,
  type TaskUpdateBody,
  taskUpdateRequestOf,
  updateTask,
} from "../actions";
import { taskFlowPorts } from "../jobs/task-flow";
import {
  presentTaskComment,
  presentTaskComments,
  presentTaskDependency,
  presentTaskTimeline,
  type TaskCommentJson,
} from "../task-collaboration-presenter";
import {
  presentProjectTasks,
  presentTask,
  presentTaskRelatives,
  presentTasks,
  withPresentedTask,
} from "../task-presenter";
import type { RequestAccess } from "./access-control";
import type { RouteHandlers } from "./api-route";
import { field, readJsonObject } from "./request-body";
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
  "GET /api/tasks/:taskId/comments": async ({ env, url, params }) =>
    json(await listTaskComments(env, params.taskId, pageParams(url))),
  "GET /api/tasks/:taskId/timeline": async ({ env, url, params }) =>
    json(await listTaskTimeline(env, params.taskId, limitParam(url))),
  "POST /api/tasks/:taskId/comments": async ({ request, env, access, params }) =>
    json(await createTaskComment(env, access.user, params.taskId, await readJsonObject(request)), 201),
  "PATCH /api/tasks/:taskId/comments/:commentId": async ({ request, env, access, params }) =>
    json(await updateTaskComment(env, access.user, params.taskId, params.commentId, await readJsonObject(request))),
  "PUT /api/tasks/:taskId/comments/:commentId/reactions/:content": async ({ env, access, params }) =>
    json(await reactToTaskComment(env, access.user, params, true)),
  "DELETE /api/tasks/:taskId/comments/:commentId/reactions/:content": async ({ env, access, params }) =>
    json(await reactToTaskComment(env, access.user, params, false)),
} satisfies RouteHandlers;

/** The comment with its reactions once the user's reaction (`:content`, `+1`, `heart`, ...) is given or taken back. */
async function reactToTaskComment(env: Env, user: AccessUser, params: Record<string, string>, react: boolean) {
  const input = { taskId: params.taskId, commentId: params.commentId, content: params.content, userId: user.id, react };
  return presentTaskComment(await reactToTaskCommentUseCase(input, createTaskCollaborationUseCasePorts(env)));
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

/**
 * The project's tasks without their descriptions or links, and by the ids of what they refer to (see
 * presentProjectTasks); getTask has one whole. Whether their assignees are members is read for them only, to know
 * whose names clients cannot look up.
 */
async function listTasks(env: Env, projectId: string) {
  const list = await listProjectTasksUseCase(projectId, createTaskUseCasePorts(env));
  return { tasks: await presentTasksOfProject(env, projectId, list.tasks), cursor: list.cursor };
}

/**
 * The project's tasks written since `changedSince` (a cursor the list gave), as the list gives them, and the next
 * cursor; `{ reset: true }` when the client must read the list whole (see listProjectTaskChangesUseCase).
 */
async function listTaskChanges(env: Env, projectId: string, changedSince: string) {
  const changes = await listProjectTaskChangesUseCase(projectId, changedSince, createTaskUseCasePorts(env));
  if (changes.reset) return { reset: true };
  return { reset: false, cursor: changes.cursor, tasks: await presentTasksOfProject(env, projectId, changes.tasks) };
}

/** Tasks as the project's list gives them, with the membership of their assignees (and no one else's) read. */
async function presentTasksOfProject(env: Env, projectId: string, tasks: Task[]) {
  const assignees = tasks.flatMap((task) => (task.assigneeUserId ? [task.assigneeUserId] : []));
  const memberIds = await currentProjectMemberIdsUseCase(projectId, assignees, createMemberUseCasePorts(env));
  return presentProjectTasks(tasks, memberIds);
}

/** A page of a task's comments, newest first (`?limit=`, `?before=&beforeId=`; MCP pages by a cursor instead). */
async function listTaskComments(env: Env, taskId: string, page: { limit: string | null; before: Cursor | null }) {
  return presentTaskComments(
    await listTaskCommentsUseCase({ taskId, ...page }, createTaskCollaborationUseCasePorts(env)),
  );
}

/** The tasks around a task, for its page opened without the project's list (see presentTaskRelatives). */
async function getTaskRelatives(env: Env, taskId: string) {
  const relatives = await getTaskRelativesUseCase(taskId, {
    tasks: createTaskUseCasePorts(env).tasks,
    dependencies: createTaskCollaborationUseCasePorts(env).collaboration,
  });
  return presentTaskRelatives(relatives);
}

/**
 * Tasks across the organization's projects that the caller can see. `assignee`: "me" (default), "any", or a
 * person's id; `status`: "open" (default) or "all"; `limit` up to 1000.
 */
async function listWorkspaceTasks(request: Request, env: Env, access: RequestAccess, workspaceId: string) {
  const params = new URL(request.url).searchParams;
  const projects = await listProjects(env, access, workspaceId);
  const assignee = params.get("assignee") || "me";
  const { tasks, truncated } = await listWorkspaceTasksUseCase(
    {
      projectIds: projects.map((project) => project.id),
      assigneeUserId: assignee === "any" ? null : assignee === "me" ? access.user.id : assignee,
      openOnly: params.get("status") !== "all",
      limit: limitParam(new URL(request.url)),
    },
    // The lists across projects (my tasks, the roadmap, ⌘K) show no descriptions, which can be long: not read.
    createTaskUseCasePorts(env),
  );
  return { tasks: presentTasks(tasks), truncated };
}

/** Open and overdue tasks of each project the person can open (`?today=YYYY-MM-DD`, their date). */
export async function projectTaskFigures(request: Request, env: Env, access: RequestAccess, workspaceId: string) {
  const today = new URL(request.url).searchParams.get("today");
  const projects = await listProjects(env, access, workspaceId);
  const projectIds = projects.map((project) => project.id);
  return projectTaskFiguresUseCase({ projectIds, today }, createTaskUseCasePorts(env));
}

/**
 * Applies one change to several tasks of a project: `{ taskIds, patch }`, the patch as for one task
 * (`bulkUpdateTasksUseCase`), with one operation id for all of them.
 */
async function updateTasks(env: Env, projectId: string, input: unknown, context?: ChangeContext) {
  const body = (input ?? {}) as { taskIds?: unknown; patch?: unknown };
  const patch =
    body.patch && typeof body.patch === "object" && !Array.isArray(body.patch)
      ? taskUpdateRequestOf(body.patch as TaskUpdateBody)
      : null;
  const ports = createBulkTaskUpdatePorts(env, () => ({ flow: taskFlowPorts(env), present: presentTask }));
  try {
    return await bulkUpdateTasksUseCase({ projectId, taskIds: body.taskIds, patch }, ports, context);
  } catch (error) {
    // 409 task_version_conflict carries the task as it is now: as JSON, as the answer is.
    throw withPresentedTask(error);
  }
}

/** A task's comments and changes in one list, newest first. */
async function listTaskTimeline(env: Env, taskId: string, limit: string | null) {
  return presentTaskTimeline(await taskTimelineUseCase({ taskId, limit }, createTaskTimelinePorts(env)));
}

/** Changes the text of a comment the user wrote. */
async function updateTaskComment(env: Env, user: AccessUser, taskId: string, commentId: string, input: unknown) {
  const body = (input as Partial<TaskCommentJson> | null)?.body;
  return presentTaskComment(
    await updateTaskCommentUseCase(
      { taskId, commentId, userId: user.id, body },
      createTaskCollaborationUseCasePorts(env),
    ),
  );
}

async function createTaskDependency(env: Env, taskId: string, input: unknown) {
  const body = input as { dependsOnTaskId?: string };
  const dependency = await createTaskDependencyUseCase(
    {
      taskId,
      dependsOnTaskId: field(body, "dependsOnTaskId"),
    },
    createTaskCollaborationUseCasePorts(env),
  );
  return presentTaskDependency(dependency);
}
