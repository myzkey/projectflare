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
  createProjectReadPorts,
  createProjectUseCasePorts,
  createTaskUseCasePorts,
  createUserUseCasePorts,
} from "../../infrastructure/adapters";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { AccessUser } from "../../infrastructure/cloudflare/identity/access-user";
import {
  createMilestone,
  createSavedView,
  createTaskCategory,
  createTaskTemplate,
  deleteMilestone,
  deleteSavedView,
  deleteTaskCategory,
  deleteTaskTemplate,
  getProject,
  listMilestones,
  listProjects,
  listSavedViews,
  listTaskCategories,
  listTaskTemplates,
  projectExportManifest,
  projectExportRows,
  reorderSavedViews,
  reorderTaskTemplates,
  updateMilestone,
  updateSavedView,
  updateTaskCategory,
  updateTaskTemplate,
} from "../actions";
import { presentProject, type ProjectJson } from "../project-presenter";
import { presentTaskStatus, presentTaskStatuses } from "../task-presenter";
import { presentUserWorkspaces, presentWorkspace } from "../workspace-presenter";
import type { RequestAccess } from "./access-control";
import type { RouteHandlers } from "./api-route";
import { readJsonObject } from "./request-body";
import { requireStored } from "./request-guards";
import { json } from "./responses";

/** The signed-in user, organizations, projects and their statuses, milestones, categories, views, templates and export. */
export const projectRoutes = {
  "GET /api/me": async ({ env, access }) => json(await getMe(env, access)),
  "PATCH /api/me": async ({ request, env, access }) => {
    await updateMe(request, env, access);
    return json(await getMe(env, access));
  },
  "GET /api/workspaces": async ({ env, access }) => json(presentUserWorkspaces(await listWorkspaces(env, access))),
  "POST /api/workspaces": async ({ request, env, access }) =>
    json(presentWorkspace(await createWorkspace(request, env, access.user)), 201),
  "GET /api/workspaces/:workspaceId/projects": async ({ env, access, params }) =>
    json(await listProjects(env, access, params.workspaceId)),
  "POST /api/workspaces/:workspaceId/projects": async ({ request, env, access, params }) =>
    json(await createProject(request, env, access.user, params.workspaceId), 201),
  "GET /api/projects": async ({ env, access }) => json(await listProjects(env, access)),
  "GET /api/projects/:projectId": async ({ env, access, params }) =>
    json(await getProject(env, access, params.projectId)),
  "PATCH /api/projects/:projectId": async ({ request, env, params }) =>
    json(await updateProject(request, env, params.projectId)),
  "GET /api/projects/:projectId/statuses": async ({ env, params }) =>
    json(await listTaskStatuses(env, params.projectId)),
  "POST /api/projects/:projectId/statuses": async ({ request, env, params }) =>
    json(await createTaskStatus(request, env, params.projectId), 201),
  "PATCH /api/projects/:projectId/statuses/:statusId": async ({ request, env, params }) =>
    json(await updateTaskStatus(request, env, params.projectId, params.statusId)),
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
} satisfies RouteHandlers;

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
