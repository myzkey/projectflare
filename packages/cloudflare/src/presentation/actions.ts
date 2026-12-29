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
import { field, hasField } from "./http/request-body";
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

/** A new task's fields as REST, MCP and the webhooks send them (see `field`: most take snake_case too). */
type TaskCreateBody = Pick<TaskJson, "title" | "description" | "status" | "priority" | "progress" | "source"> & {
  assigneeUserId?: string | null;
  startsOn?: string | null;
  dueOn?: string | null;
  /** An older name of `dueOn`, read when that is empty. */
  dueDate?: string;
  parentTaskId?: string | null;
  categoryId?: string | null;
  categoryName?: string | null;
  milestoneId?: string | null;
  milestoneName?: string | null;
  milestoneDueOn?: string | null;
  tags?: string | string[];
  externalUrl?: string | null;
  githubIssueUrl?: string | null;
  backlogIssueUrl?: string | null;
};

/** A new task from a request's body (camelCase or snake_case keys). */
export async function createTaskFrom(env: Env, projectId: string, input: unknown, context?: ChangeContext) {
  const body = input as Partial<TaskCreateBody>;
  return createTaskFlowUseCase(
    {
      projectId,
      title: body.title,
      description: body.description,
      status: body.status,
      priority: body.priority,
      assigneeUserId: field(body, "assigneeUserId"),
      startsOn: field(body, "startsOn"),
      dueOn: field(body, "dueOn") || body.dueDate,
      progress: body.progress,
      parentTaskId: field(body, "parentTaskId"),
      categoryId: field(body, "categoryId"),
      categoryName: field(body, "categoryName"),
      milestoneId: field(body, "milestoneId"),
      milestoneName: field(body, "milestoneName"),
      milestoneDueOn: field(body, "milestoneDueOn"),
      tags: body.tags,
      source: body.source,
      externalUrl: field(body, "externalUrl"),
      githubIssueUrl: field(body, "githubIssueUrl"),
      backlogIssueUrl: field(body, "backlogIssueUrl"),
    },
    taskFlowPorts(env),
    context,
  );
}

/** A task change as REST and MCP send it (see `field`: most take snake_case too). */
export type TaskUpdateBody = Partial<
  Pick<TaskJson, "title" | "description" | "status" | "priority" | "progress"> & {
    assigneeUserId: string | null;
    startsOn: string | null;
    dueOn: string | null;
    categoryId: string | null;
    milestoneId: string | null;
    /** camelCase only. */
    categoryName: string | null;
    /** camelCase only. */
    milestoneName: string | null;
    parentTaskId: string | null;
    tags: string | string[];
    expectedVersion: unknown;
  }
>;

export async function updateTask(env: Env, taskId: string, input: unknown, context?: ChangeContext) {
  const body = input as TaskUpdateBody;
  const version = field(body, "expectedVersion");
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
  const request: TaskUpdateRequest = {
    title: body.title,
    description: body.description,
    status: body.status,
    priority: body.priority,
    // A date given as null clears it; a date left out keeps it.
    startsOn: field(body, "startsOn"),
    dueOn: field(body, "dueOn"),
    progress: body.progress,
  };
  // A key left out keeps the field: only the keys sent are passed on.
  if (hasField(body, "assigneeUserId")) request.assigneeUserId = field(body, "assigneeUserId");
  if (hasField(body, "categoryId")) request.categoryId = field(body, "categoryId");
  else if (Object.hasOwn(body, "categoryName")) request.categoryName = body.categoryName;
  if (hasField(body, "milestoneId")) request.milestoneId = field(body, "milestoneId");
  else if (Object.hasOwn(body, "milestoneName")) request.milestoneName = body.milestoneName;
  if (Object.hasOwn(body, "tags")) request.tags = body.tags;
  if (hasField(body, "parentTaskId")) request.parentTaskId = field(body, "parentTaskId");
  return request;
}

/** A task, whole (404 task_not_found when there is none): `GET /api/tasks/:taskId` and `projectflare.tasks.get`. */
export async function getTask(env: Env, taskId: string) {
  return presentTask(await getTaskUseCase(taskId, createTaskReadPorts(env)));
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

/** A wiki page, or a change of one, as REST and MCP send it (see `field`: all but title and slug take snake_case too). */
type WikiPageBody = Partial<Pick<WikiPageJson, "title" | "slug">> & {
  bodyMarkdown?: string;
  parentPageId?: string | null;
  expectedRevision?: number | null;
};

export async function createWikiPage(env: Env, user: AccessUser, projectId: string, input: unknown) {
  const body = input as WikiPageBody;
  const page = await createWikiPageUseCase(
    {
      projectId,
      authorUserId: user.id,
      title: body.title,
      slug: body.slug,
      bodyMarkdown: field(body, "bodyMarkdown"),
      parentPageId: field(body, "parentPageId"),
    },
    createWikiUseCasePorts(env),
  );
  return presentWikiPage(page);
}

export async function updateWikiPage(env: Env, user: AccessUser, pageId: string, input: unknown) {
  const body = input as WikiPageBody;
  const page = await updateWikiPageUseCase(
    pageId,
    {
      authorUserId: user.id,
      title: body.title,
      slug: body.slug,
      bodyMarkdown: field(body, "bodyMarkdown"),
      // Left out keeps the page where it is; null or "" puts it at the top.
      parentPageId: field(body, "parentPageId"),
      expectedRevision: field(body, "expectedRevision"),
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
