/**
 * What the REST routes and the MCP tools do, given parsed input and an already authorized caller.
 * Both call these, so the business flow (plugin hooks, notifications) exists once. The ports come from the
 * composition root (infrastructure/adapters.ts): the demo's adapters without a database, so nothing here asks.
 * Authorization is not checked here: callers run `authorizeApiRoute` (REST) or the same rule via the MCP executor.
 */
import { currentProjectMemberIdsUseCase } from "@projectflare/core/application/usecases/manage-members";
import { notifyProjectUseCase } from "@projectflare/core/application/usecases/manage-notifications";
import { getProjectUseCase, listVisibleProjectsUseCase } from "@projectflare/core/application/usecases/manage-projects";
import {
  updateTaskCommentUseCase,
  createTaskDependencyUseCase,
  listProjectDependenciesUseCase,
  listProjectDependencyEdgesUseCase,
  listTaskCommentsUseCase,
  listTaskDependenciesUseCase,
} from "@projectflare/core/application/usecases/manage-task-collaboration";
import {
  getTaskRelativesUseCase,
  getTaskUseCase,
  listProjectTaskChangesUseCase,
  listProjectTasksUseCase,
  listWorkspaceTasksUseCase,
  projectTaskFiguresUseCase,
} from "@projectflare/core/application/usecases/manage-tasks";
import {
  bulkUpdateTasksUseCase,
  createTaskCommentFlowUseCase,
  createTaskFlowUseCase,
  updateTaskFlowUseCase,
} from "@projectflare/core/application/usecases/task-flow";
import type { ProjectNotificationRequest } from "@projectflare/core/ports/notifications";
import type { TaskUpdateRequest } from "@projectflare/core/ports/task-flow";
import {
  createWikiPageUseCase,
  getWikiRevisionUseCase,
  restoreWikiRevisionUseCase,
  getWikiPageUseCase,
  listWikiPageTreeUseCase,
  listWikiRevisionsUseCase,
  moveWikiPageUseCase,
  updateWikiPageUseCase,
} from "@projectflare/core/application/usecases/manage-wiki";
import { parseTaskVersion, type Task } from "@projectflare/core/domain/task";
import type { ChangeContext } from "@projectflare/core/domain/task-history";
import {
  projectExportManifestUseCase,
  projectExportRowsUseCase,
} from "@projectflare/core/application/usecases/export-project";
import {
  createMilestoneUseCase,
  deleteMilestoneUseCase,
  listMilestonesUseCase,
  updateMilestoneUseCase,
} from "@projectflare/core/application/usecases/manage-milestones";
import {
  createTaskCategoryUseCase,
  deleteTaskCategoryUseCase,
  listTaskCategoriesUseCase,
  updateTaskCategoryUseCase,
} from "@projectflare/core/application/usecases/manage-task-categories";
import {
  createTaskTemplateUseCase,
  deleteTaskTemplateUseCase,
  listTaskTemplatesUseCase,
  reorderTaskTemplatesUseCase,
  type TaskTemplateInput,
  updateTaskTemplateUseCase,
} from "@projectflare/core/application/usecases/manage-task-templates";
import {
  createSavedViewUseCase,
  deleteSavedViewUseCase,
  listSavedViewsUseCase,
  reorderSavedViewsUseCase,
  type SavedViewInput,
  updateSavedViewUseCase,
  type ViewAccess,
} from "@projectflare/core/application/usecases/manage-saved-views";
import { taskTimelineUseCase } from "@projectflare/core/application/usecases/task-history";
import {
  presentWikiPage,
  presentWikiTree,
  presentWikiRevision,
  presentWikiRevisionSummaries,
  type WikiPageJson,
} from "./wiki-presenter";
import { presentSavedView, presentSavedViews } from "./saved-view-presenter";
import { presentTaskTemplate, presentTaskTemplates } from "./task-template-presenter";
import type { Env } from "../infrastructure/cloudflare/env";
import type { AccessUser } from "../infrastructure/cloudflare/identity/access-user";
import { commentFlowPorts, taskFlowPorts } from "./automation/task-flow";
import type { RequestAccess } from "./http/access-control";
import { createSchemaStatus } from "../infrastructure/database/schema-status";
import { createPluginCatalog } from "../infrastructure/cloudflare/plugins/builtin";
import {
  createD1ProjectExportRepository,
  createMemberUseCasePorts,
  createMilestoneUseCasePorts,
  createPluginRepository,
  createPluginRuntime,
  createProjectNotificationPorts,
  createProjectReadPorts,
  createSavedViewUseCasePorts,
  createTaskCategoryUseCasePorts,
  createBulkTaskUpdatePorts,
  createTaskChangePorts,
  createTaskCollaborationReadPorts,
  createTaskCollaborationUseCasePorts,
  createTaskReadPorts,
  createTaskTemplateUseCasePorts,
  createTaskTimelinePorts,
  createWikiReadPorts,
  createWikiUseCasePorts,
} from "../infrastructure/adapters";
import {
  presentProjectTasks,
  presentTask,
  presentTaskRelatives,
  presentTasks,
  type TaskJson,
  withPresentedTask,
} from "./task-presenter";
import {
  presentMilestone,
  presentMilestones,
  presentProject,
  presentProjects,
  presentTaskCategories,
  presentTaskCategory,
} from "./project-presenter";
import {
  presentTaskComment,
  presentTaskComments,
  presentTaskDependencies,
  presentTaskDependency,
  presentTaskDependencyEdges,
  presentTaskTimeline,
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

/**
 * The project's tasks without their descriptions or links, and by the ids of what they refer to (see
 * presentProjectTasks); getTask has one whole. Whether their assignees are members is read for them only, to know
 * whose names clients cannot look up.
 */
export async function listTasks(env: Env, projectId: string) {
  const list = await listProjectTasksUseCase(projectId, createTaskReadPorts(env));
  return { tasks: await presentTasksOfProject(env, projectId, list.tasks), cursor: list.cursor };
}

/**
 * The project's tasks written since `changedSince` (a cursor the list gave), as the list gives them, and the next
 * cursor; `{ reset: true }` when the client must read the list whole (see listProjectTaskChangesUseCase).
 */
export async function listTaskChanges(env: Env, projectId: string, changedSince: string) {
  const changes = await listProjectTaskChangesUseCase(projectId, changedSince, createTaskReadPorts(env));
  if (changes.reset) return { reset: true };
  return { reset: false, cursor: changes.cursor, tasks: await presentTasksOfProject(env, projectId, changes.tasks) };
}

/** Tasks as the project's list gives them, with the membership of their assignees (and no one else's) read. */
async function presentTasksOfProject(env: Env, projectId: string, tasks: Task[]) {
  const assignees = tasks.flatMap((task) => (task.assigneeUserId ? [task.assigneeUserId] : []));
  const memberIds = await currentProjectMemberIdsUseCase(projectId, assignees, createMemberUseCasePorts(env));
  return presentProjectTasks(tasks, memberIds);
}

export async function getTask(env: Env, taskId: string) {
  return presentTask(await getTaskUseCase(taskId, createTaskReadPorts(env)));
}

/** The tasks around a task, for its page opened without the project's list (see presentTaskRelatives). */
export async function getTaskRelatives(env: Env, taskId: string) {
  const relatives = await getTaskRelativesUseCase(taskId, {
    tasks: createTaskReadPorts(env).tasks,
    dependencies: createTaskCollaborationReadPorts(env).collaboration,
  });
  return presentTaskRelatives(relatives);
}

/**
 * Tasks across the organization's projects that the caller can see. `assignee`: "me" (default), "any", or a
 * person's id; `status`: "open" (default) or "all"; `limit` up to 1000.
 */
export async function listWorkspaceTasks(request: Request, env: Env, access: RequestAccess, workspaceId: string) {
  const params = new URL(request.url).searchParams;
  const projects = await listProjects(env, access, workspaceId);
  const assignee = params.get("assignee") || "me";
  const { tasks, truncated } = await listWorkspaceTasksUseCase(
    {
      projectIds: projects.map((project) => project.id),
      assigneeUserId: assignee === "any" ? null : assignee === "me" ? access.user.id : assignee,
      openOnly: params.get("status") !== "all",
      limit: params.get("limit"),
    },
    // The lists across projects (my tasks, the roadmap, ⌘K) show no descriptions, which can be long: not read.
    createTaskReadPorts(env),
  );
  return { tasks: presentTasks(tasks), truncated };
}

/** Open and overdue tasks of each project the person can open (`?today=YYYY-MM-DD`, their date). */
export async function projectTaskFigures(request: Request, env: Env, access: RequestAccess, workspaceId: string) {
  const today = new URL(request.url).searchParams.get("today");
  const projects = await listProjects(env, access, workspaceId);
  const projectIds = projects.map((project) => project.id);
  return projectTaskFiguresUseCase({ projectIds, today }, createTaskReadPorts(env));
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
type TaskUpdateBody = Partial<TaskJson> & {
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
function taskUpdateRequestOf(body: TaskUpdateBody): TaskUpdateRequest {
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

/**
 * Applies one change to several tasks of a project: `{ taskIds, patch }`, the patch as for one task
 * (`bulkUpdateTasksUseCase`), with one operation id for all of them.
 */
export async function updateTasks(env: Env, projectId: string, input: unknown, context?: ChangeContext) {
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

/** The project's milestones, by due date, with how many of their tasks are done. */
export async function listMilestones(env: Env, projectId: string) {
  return presentMilestones(await listMilestonesUseCase(projectId, createMilestoneUseCasePorts(env)));
}

type MilestoneBody = { name?: string | null; dueOn?: string | null; due_on?: string | null };
const dueOf = (body: MilestoneBody) => ("dueOn" in body ? body.dueOn : "due_on" in body ? body.due_on : undefined);

export async function createMilestone(env: Env, projectId: string, input: unknown) {
  const body = (input ?? {}) as MilestoneBody;
  return presentMilestone(
    await createMilestoneUseCase({ projectId, name: body.name, dueOn: dueOf(body) }, createMilestoneUseCasePorts(env)),
  );
}

export async function updateMilestone(env: Env, projectId: string, milestoneId: string, input: unknown) {
  const body = (input ?? {}) as MilestoneBody;
  return presentMilestone(
    await updateMilestoneUseCase(
      { projectId, milestoneId, name: "name" in body ? body.name : undefined, dueOn: dueOf(body) },
      createMilestoneUseCasePorts(env),
    ),
  );
}

export async function deleteMilestone(env: Env, projectId: string, milestoneId: string) {
  await deleteMilestoneUseCase({ projectId, milestoneId }, createMilestoneUseCasePorts(env));
}

/** The project's task categories, by name, with how many tasks each has. */
export async function listTaskCategories(env: Env, projectId: string) {
  return presentTaskCategories(await listTaskCategoriesUseCase(projectId, createTaskCategoryUseCasePorts(env)));
}

type CategoryBody = { name?: string | null; color?: string | null };

export async function createTaskCategory(env: Env, projectId: string, input: unknown) {
  const body = (input ?? {}) as CategoryBody;
  return presentTaskCategory(
    await createTaskCategoryUseCase(
      { projectId, name: body.name, color: body.color },
      createTaskCategoryUseCasePorts(env),
    ),
  );
}

export async function updateTaskCategory(env: Env, projectId: string, categoryId: string, input: unknown) {
  const body = (input ?? {}) as CategoryBody;
  return presentTaskCategory(
    await updateTaskCategoryUseCase(
      {
        projectId,
        categoryId,
        name: "name" in body ? body.name : undefined,
        color: "color" in body ? body.color : undefined,
      },
      createTaskCategoryUseCasePorts(env),
    ),
  );
}

export async function deleteTaskCategory(env: Env, projectId: string, categoryId: string) {
  await deleteTaskCategoryUseCase({ projectId, categoryId }, createTaskCategoryUseCasePorts(env));
}

/** The project's task templates, in their order. */
export async function listTaskTemplates(env: Env, projectId: string) {
  return presentTaskTemplates(await listTaskTemplatesUseCase(projectId, createTaskTemplateUseCasePorts(env)));
}

function templateInput(input: unknown): TaskTemplateInput {
  const body = (input ?? {}) as Record<string, unknown>;
  const pick = (...keys: string[]) => {
    const key = keys.find((name) => Object.hasOwn(body, name));
    return key ? body[key] : undefined;
  };
  return {
    name: pick("name"),
    title: pick("title"),
    description: pick("description"),
    priority: pick("priority"),
    categoryId: pick("categoryId", "category_id"),
    tags: pick("tags"),
  };
}

export async function createTaskTemplate(env: Env, user: { id: string } | null, projectId: string, input: unknown) {
  return presentTaskTemplate(
    await createTaskTemplateUseCase(
      { projectId, userId: user?.id ?? null, ...templateInput(input) },
      createTaskTemplateUseCasePorts(env),
    ),
  );
}

export async function updateTaskTemplate(env: Env, projectId: string, templateId: string, input: unknown) {
  return presentTaskTemplate(
    await updateTaskTemplateUseCase(
      { projectId, templateId, ...templateInput(input) },
      createTaskTemplateUseCasePorts(env),
    ),
  );
}

export async function deleteTaskTemplate(env: Env, projectId: string, templateId: string) {
  await deleteTaskTemplateUseCase({ projectId, templateId }, createTaskTemplateUseCasePorts(env));
}

export async function reorderTaskTemplates(env: Env, projectId: string, input: unknown) {
  return presentTaskTemplates(
    await reorderTaskTemplatesUseCase(
      { projectId, ids: ((input ?? {}) as { ids?: unknown }).ids },
      createTaskTemplateUseCasePorts(env),
    ),
  );
}

function viewInput(input: unknown): SavedViewInput {
  const body = (input ?? {}) as Record<string, unknown>;
  return { name: body.name, layout: body.layout, state: body.state, shared: body.shared };
}

export async function listSavedViews(env: Env, access: ViewAccess, projectId: string) {
  return presentSavedViews(await listSavedViewsUseCase({ projectId, actor: access }, createSavedViewUseCasePorts(env)));
}

export async function createSavedView(env: Env, access: ViewAccess, projectId: string, input: unknown) {
  return presentSavedView(
    await createSavedViewUseCase({ projectId, actor: access, ...viewInput(input) }, createSavedViewUseCasePorts(env)),
  );
}

export async function updateSavedView(env: Env, access: ViewAccess, projectId: string, viewId: string, input: unknown) {
  return presentSavedView(
    await updateSavedViewUseCase(
      { projectId, viewId, actor: access, ...viewInput(input) },
      createSavedViewUseCasePorts(env),
    ),
  );
}

export async function deleteSavedView(env: Env, access: ViewAccess, projectId: string, viewId: string) {
  await deleteSavedViewUseCase({ projectId, viewId, actor: access }, createSavedViewUseCasePorts(env));
}

export async function reorderSavedViews(env: Env, access: ViewAccess, projectId: string, input: unknown) {
  const body = (input ?? {}) as { shared?: unknown; ids?: unknown };
  return presentSavedViews(
    await reorderSavedViewsUseCase(
      { projectId, actor: access, shared: body.shared, ids: body.ids },
      createSavedViewUseCasePorts(env),
    ),
  );
}

/** The project export's manifest: its format, the app and schema it comes from, and the counts. */
export async function projectExportManifest(env: Env, projectId: string) {
  return projectExportManifestUseCase(
    {
      projectId,
      appVersion: env.APP_VERSION ?? "dev",
      // Recorded by the migration tools: a database set up otherwise (e.g. in tests) has no record.
      // Recorded by the migration tools: none without a database (the demo).
      schemaMigration: await createSchemaStatus(env)
        .latest()
        .catch(() => null),
      now: new Date().toISOString(),
    },
    createD1ProjectExportRepository(env),
  );
}

/** One page of the project export's rows of a kind (`?kind=&after=&limit=`). */
export async function projectExportRows(env: Env, projectId: string, url: URL) {
  return projectExportRowsUseCase(
    {
      projectId,
      kind: url.searchParams.get("kind"),
      after: url.searchParams.get("after"),
      limit: Number(url.searchParams.get("limit")),
    },
    createD1ProjectExportRepository(env),
  );
}

/** A task's comments and changes in one list, newest first (the demo records no changes: its comments only). */
export async function listTaskTimeline(env: Env, taskId: string, limit: number) {
  return presentTaskTimeline(await taskTimelineUseCase({ taskId, limit }, createTaskTimelinePorts(env)));
}

/** Changes the text of a comment the user wrote. */
export async function updateTaskComment(env: Env, user: AccessUser, taskId: string, commentId: string, input: unknown) {
  const body = (input as Partial<TaskCommentJson> | null)?.body;
  return presentTaskComment(
    await updateTaskCommentUseCase(
      { taskId, commentId, userId: user.id, body },
      createTaskCollaborationUseCasePorts(env),
    ),
  );
}

export async function createTaskComment(env: Env, user: AccessUser, taskId: string, input: unknown) {
  const body = input as Partial<TaskCommentJson>;
  return presentTaskComment(
    await createTaskCommentFlowUseCase({ taskId, author: user, body: body.body }, commentFlowPorts(env)),
  );
}

/** The project's pages as the tree lists them (id, parent, title, revision): the rest comes with getWikiPage. */
export async function listWikiPageTree(env: Env, projectId: string) {
  return presentWikiTree(await listWikiPageTreeUseCase(projectId, createWikiReadPorts(env)));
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

/** Puts a wiki page under another page of its project, or at the top. */
export async function moveWikiPage(env: Env, pageId: string, input: unknown) {
  const body = (input ?? {}) as { parentPageId?: string | null; beforePageId?: string | null };
  return presentWikiPage(
    await moveWikiPageUseCase(
      { pageId, parentPageId: body.parentPageId ?? null, beforePageId: body.beforePageId ?? null },
      createWikiUseCasePorts(env),
    ),
  );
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

export async function listWikiRevisions(env: Env, pageId: string) {
  return presentWikiRevisionSummaries(await listWikiRevisionsUseCase(pageId, createWikiReadPorts(env)));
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

export async function createTaskDependency(env: Env, taskId: string, input: unknown) {
  const body = input as { dependsOnTaskId?: string; depends_on_task_id?: string };
  const dependency = await createTaskDependencyUseCase(
    {
      taskId,
      dependsOnTaskId: body.dependsOnTaskId ?? body.depends_on_task_id,
    },
    createTaskCollaborationUseCasePorts(env),
  );
  return presentTaskDependency(dependency);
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

export function createPluginPorts(env: Env) {
  return {
    catalog: createPluginCatalog(),
    plugins: createPluginRepository(env),
    runtime: createPluginRuntime(env),
  };
}

export async function getWikiRevision(env: Env, pageId: string, revisionId: string) {
  return presentWikiRevision(await getWikiRevisionUseCase(pageId, revisionId, createWikiReadPorts(env)));
}

export async function restoreWikiRevision(
  env: Env,
  user: AccessUser,
  pageId: string,
  revisionId: string,
  input: unknown,
) {
  const body = (input ?? {}) as { expectedRevision?: number | null };
  return presentWikiPage(
    await restoreWikiRevisionUseCase(
      { pageId, revisionId, authorUserId: user.id, expectedRevision: body.expectedRevision },
      createWikiUseCasePorts(env),
    ),
  );
}
