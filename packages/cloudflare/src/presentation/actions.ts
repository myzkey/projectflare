/**
 * What the REST routes share with the MCP tools and the background jobs (webhooks, the queue), given parsed input
 * and an already authorized caller: projects, tasks, comments, dependencies, wiki pages and project notifications.
 * Each exists once, so the business flow (plugin hooks, notifications) is the same for every caller. What only a
 * REST route does is in its *-routes.ts file. The ports come from the composition root (infrastructure/adapters.ts):
 * the demo's adapters without a database, so nothing here asks.
 * Authorization is not checked here: callers run `authorizeApiRoute` (REST) or the same rule via the MCP executor.
 */
import { notifyProjectUseCase } from "@projectflare/core/application/usecases/manage-notifications";
import { getProjectUseCase, listVisibleProjectsUseCase } from "@projectflare/core/application/usecases/manage-projects";
import {
  listProjectDependenciesUseCase,
  listProjectDependencyEdgesUseCase,
  listTaskCommentsUseCase,
  listTaskDependenciesUseCase,
} from "@projectflare/core/application/usecases/manage-task-collaboration";
import { getTaskUseCase } from "@projectflare/core/application/usecases/manage-tasks";
import {
  createTaskCommentFlowUseCase,
  createTaskFlowUseCase,
  updateTaskFlowUseCase,
} from "@projectflare/core/application/usecases/task-flow";
import type { ProjectNotificationRequest } from "@projectflare/core/ports/notifications";
import type { TaskUpdateRequest } from "@projectflare/core/ports/task-flow";
import {
  createWikiPageUseCase,
  getWikiPageUseCase,
  updateWikiPageUseCase,
} from "@projectflare/core/application/usecases/manage-wiki";
import { parseTaskVersion } from "@projectflare/core/domain/task";
import type { ChangeContext } from "@projectflare/core/domain/task-history";
import { presentWikiPage, type WikiPageJson } from "./wiki-presenter";
import type { Env } from "../infrastructure/cloudflare/env";
import type { AccessUser } from "../infrastructure/cloudflare/identity/access-user";
import { commentFlowPorts, taskFlowPorts } from "./jobs/task-flow";
import type { RequestAccess } from "./http/access-control";
import {
  createProjectNotificationPorts,
  createProjectReadPorts,
  createTaskChangePorts,
  createTaskCollaborationReadPorts,
  createTaskReadPorts,
  createWikiReadPorts,
  createWikiUseCasePorts,
} from "../infrastructure/adapters";
import { presentTask, type TaskJson, withPresentedTask } from "./task-presenter";
import { presentProject, presentProjects } from "./project-presenter";
import {
  presentTaskComment,
  presentTaskComments,
  presentTaskDependencies,
  presentTaskDependencyEdges,
  type TaskCommentJson,
} from "./task-collaboration-presenter";

/** The projects the user can open as JSON, each with the user's role there (my_role). */
export async function listProjects(env: Env, access: RequestAccess, workspaceId?: string) {
  return presentProjects(await listVisibleProjectsUseCase({ workspaceId }, access, createProjectReadPorts(env)));
}

export async function getProject(env: Env, access: RequestAccess, projectId: string) {
  const project = await getProjectUseCase(projectId, createProjectReadPorts(env));
  return project && presentProject({ ...project, myRole: await access.projectRole(projectId) });
}

/** A new task as JSON (`createTaskFrom` gives the Task). */
export async function createTask(env: Env, projectId: string, input: unknown, context?: ChangeContext) {
  return presentTask(await createTaskFrom(env, projectId, input, context));
}

/** A new task from a request's body (camelCase or snake_case keys). */
export async function createTaskFrom(env: Env, projectId: string, input: unknown, context?: ChangeContext) {
  const body = input as Partial<TaskJson> & {
    dueDate?: string;
    dueOn?: string;
    parentTaskId?: string | null;
    categoryId?: string | null;
    milestoneId?: string | null;
    categoryName?: string;
    category_name?: string;
    milestoneName?: string;
    milestone_name?: string;
    milestoneDueOn?: string;
    milestone_due_on?: string;
    assigneeUserId?: string | null;
    tags?: string | string[];
  };
  return createTaskFlowUseCase(
    {
      projectId,
      title: body.title,
      description: body.description,
      status: body.status,
      priority: body.priority,
      assigneeUserId: body.assigneeUserId,
      startsOn: body.starts_on ?? (body as { startsOn?: string }).startsOn,
      dueOn: body.due_on || body.dueOn || body.dueDate,
      progress: body.progress,
      parentTaskId: body.parent_task_id ?? body.parentTaskId,
      categoryId: body.category_id ?? body.categoryId,
      categoryName: body.categoryName ?? body.category_name,
      milestoneId: body.milestone_id ?? body.milestoneId,
      milestoneName: body.milestoneName ?? body.milestone_name,
      milestoneDueOn: body.milestoneDueOn ?? body.milestone_due_on,
      tags: body.tags,
      source: body.source,
      externalUrl: body.external_url,
      githubIssueUrl: body.github_issue_url,
      backlogIssueUrl: body.backlog_issue_url,
    },
    taskFlowPorts(env),
    context,
  );
}

/** A task change as REST and MCP send it: camelCase or snake_case keys. */
export type TaskUpdateBody = Partial<TaskJson> & {
  assigneeUserId?: string | null;
  startsOn?: string | null;
  dueOn?: string | null;
  categoryId?: string | null;
  milestoneId?: string | null;
  categoryName?: string | null;
  milestoneName?: string | null;
  parentTaskId?: string | null;
  tags?: string | string[];
  expectedVersion?: unknown;
  expected_version?: unknown;
};

export async function updateTask(env: Env, taskId: string, input: unknown, context?: ChangeContext) {
  const body = input as TaskUpdateBody;
  const version = body.expectedVersion ?? body.expected_version;
  // The version the change was made against is checked where it is saved (the demo saves nothing).
  const changes = taskChangePorts(env, context, (request) => ({
    ...request,
    expectedVersion: parseTaskVersion(version),
  }));
  return changes.updateTask(taskId, taskUpdateRequestOf(body));
}

/**
 * How tasks are changed: through the task flow where they are saved (the composition root's demo answers a change by
 * echoing it). `withVersion` adds what the change was made against.
 */
function taskChangePorts(
  env: Env,
  context: ChangeContext | undefined,
  withVersion: (request: TaskUpdateRequest) => TaskUpdateRequest = (request) => request,
) {
  return createTaskChangePorts(env, async (taskId, request) => {
    try {
      return presentTask(await updateTaskFlowUseCase(taskId, withVersion(request), taskFlowPorts(env), context));
    } catch (error) {
      // 409 task_version_conflict carries the task as it is now: as JSON, as the answer is.
      throw withPresentedTask(error);
    }
  });
}

/** The fields of a task change; the version it was made against is read by the caller. */
export function taskUpdateRequestOf(body: TaskUpdateBody): TaskUpdateRequest {
  const has = (...keys: string[]) => keys.some((key) => Object.hasOwn(body, key));
  const request: TaskUpdateRequest = {
    title: body.title,
    description: body.description,
    status: body.status,
    priority: body.priority,
    // A date given as null clears it; a date left out keeps it.
    startsOn: has("startsOn") ? body.startsOn : body.starts_on,
    dueOn: has("dueOn") ? body.dueOn : body.due_on,
    progress: body.progress,
  };
  // A key left out keeps the field: only the keys sent are passed on.
  if (has("assigneeUserId")) request.assigneeUserId = body.assigneeUserId;
  if (has("categoryId", "category_id")) request.categoryId = body.categoryId ?? body.category_id;
  else if (has("categoryName")) request.categoryName = body.categoryName;
  if (has("milestoneId", "milestone_id")) request.milestoneId = body.milestoneId ?? body.milestone_id;
  else if (has("milestoneName")) request.milestoneName = body.milestoneName;
  if (has("tags")) request.tags = body.tags;
  if (has("parentTaskId", "parent_task_id")) request.parentTaskId = body.parentTaskId ?? body.parent_task_id;
  return request;
}

/** A task, whole (404 task_not_found when there is none): `GET /api/tasks/:taskId` and `projectflare.tasks.get`. */
export async function getTask(env: Env, taskId: string) {
  return presentTask(await getTaskUseCase(taskId, createTaskReadPorts(env)));
}

export async function listTaskComments(
  env: Env,
  taskId: string,
  options: { limit: number; before: { createdAt: string; id: string } | null },
) {
  const { limit, before } = options;
  return presentTaskComments(
    await listTaskCommentsUseCase({ taskId, limit, before }, createTaskCollaborationReadPorts(env)),
  );
}

export async function createTaskComment(env: Env, user: AccessUser, taskId: string, input: unknown) {
  const body = input as Partial<TaskCommentJson>;
  return presentTaskComment(
    await createTaskCommentFlowUseCase({ taskId, author: user, body: body.body }, commentFlowPorts(env)),
  );
}

export async function getWikiPage(env: Env, pageId: string) {
  const page = await getWikiPageUseCase(pageId, createWikiReadPorts(env));
  return page ? presentWikiPage(page) : null;
}

export async function createWikiPage(env: Env, user: AccessUser, projectId: string, input: unknown) {
  const body = input as Partial<WikiPageJson> & { bodyMarkdown?: string; parentPageId?: string | null };
  const page = await createWikiPageUseCase(
    {
      projectId,
      authorUserId: user.id,
      title: body.title,
      slug: body.slug,
      bodyMarkdown: body.bodyMarkdown ?? body.body_markdown,
      parentPageId: body.parentPageId ?? body.parent_page_id,
    },
    createWikiUseCasePorts(env),
  );
  return presentWikiPage(page);
}

export async function updateWikiPage(env: Env, user: AccessUser, pageId: string, input: unknown) {
  const body = input as Partial<WikiPageJson> & {
    bodyMarkdown?: string;
    parentPageId?: string | null;
    expectedRevision?: number | null;
  };
  const page = await updateWikiPageUseCase(
    pageId,
    {
      authorUserId: user.id,
      title: body.title,
      slug: body.slug,
      bodyMarkdown: body.bodyMarkdown ?? body.body_markdown,
      // Left out keeps the page where it is; null or "" puts it at the top.
      parentPageId: "parentPageId" in body ? body.parentPageId : body.parent_page_id,
      expectedRevision: body.expectedRevision,
    },
    createWikiUseCasePorts(env),
  );
  return presentWikiPage(page);
}

export async function listTaskDependencies(env: Env, taskId: string) {
  return presentTaskDependencies(await listTaskDependenciesUseCase(taskId, createTaskCollaborationReadPorts(env)));
}

/** The project's dependencies; `edges` leaves out the tasks' titles and the time (the chart has the tasks). */
export async function listProjectDependencies(env: Env, projectId: string, fields: "all" | "edges" = "all") {
  if (fields === "edges") {
    return presentTaskDependencyEdges(
      await listProjectDependencyEdgesUseCase(projectId, createTaskCollaborationReadPorts(env)),
    );
  }
  return presentTaskDependencies(
    await listProjectDependenciesUseCase(projectId, createTaskCollaborationReadPorts(env)),
  );
}

export async function notifyProject(
  env: Env,
  projectId: string,
  input: ProjectNotificationRequest,
  options: { id?: string } = {},
) {
  // The demo sends no notifications.
  const ports = createProjectNotificationPorts(env);
  if (!ports) return;
  await notifyProjectUseCase(projectId, input, ports, options);
}
