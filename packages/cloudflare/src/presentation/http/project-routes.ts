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
import { updateProfileUseCase } from "@projectflare/core/application/usecases/manage-profile";
import {
  createProjectUseCase,
  createWorkspaceUseCase,
  listWorkspacesUseCase,
  updateProjectUseCase,
} from "@projectflare/core/application/usecases/manage-projects";
import {
  createSavedViewUseCase,
  deleteSavedViewUseCase,
  listSavedViewsUseCase,
  reorderSavedViewsUseCase,
  type SavedViewInput,
  updateSavedViewUseCase,
  type ViewAccess,
} from "@projectflare/core/application/usecases/manage-saved-views";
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
  createTaskStatusUseCase,
  listTaskStatusesUseCase,
  updateTaskStatusUseCase,
} from "@projectflare/core/application/usecases/manage-tasks";
import {
  createD1ProjectExportRepository,
  createMilestoneUseCasePorts,
  createProjectReadPorts,
  createProjectUseCasePorts,
  createSavedViewUseCasePorts,
  createTaskCategoryUseCasePorts,
  createTaskTemplateUseCasePorts,
  createTaskUseCasePorts,
  createUserUseCasePorts,
} from "../../infrastructure/adapters";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { AccessUser } from "../../infrastructure/cloudflare/identity/access-user";
import { createSchemaStatus } from "../../infrastructure/database/schema-status";
import { getProject, listProjects } from "../actions";
import {
  presentMilestone,
  presentMilestones,
  presentProject,
  type ProjectJson,
  presentTaskCategories,
  presentTaskCategory,
} from "../project-presenter";
import { presentSavedView, presentSavedViews } from "../saved-view-presenter";
import { presentTaskTemplate, presentTaskTemplates } from "../task-template-presenter";
import { presentTaskStatus, presentTaskStatuses } from "../task-presenter";
import { presentUserWorkspaces, presentWorkspace } from "../workspace-presenter";
import type { RequestAccess } from "./access-control";
import type { RouteHandlers } from "./api-route";
import { readJsonObject } from "./request-body";
import { requireStored } from "./request-guards";
import { json } from "./responses";
import { limitParam } from "./paging";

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

/** The project's milestones, by due date, with how many of their tasks are done. */
async function listMilestones(env: Env, projectId: string) {
  return presentMilestones(await listMilestonesUseCase(projectId, createMilestoneUseCasePorts(env)));
}

type MilestoneBody = { name?: string | null; dueOn?: string | null; due_on?: string | null };
const dueOf = (body: MilestoneBody) => ("dueOn" in body ? body.dueOn : "due_on" in body ? body.due_on : undefined);

async function createMilestone(env: Env, projectId: string, input: unknown) {
  const body = (input ?? {}) as MilestoneBody;
  return presentMilestone(
    await createMilestoneUseCase({ projectId, name: body.name, dueOn: dueOf(body) }, createMilestoneUseCasePorts(env)),
  );
}

async function updateMilestone(env: Env, projectId: string, milestoneId: string, input: unknown) {
  const body = (input ?? {}) as MilestoneBody;
  return presentMilestone(
    await updateMilestoneUseCase(
      { projectId, milestoneId, name: "name" in body ? body.name : undefined, dueOn: dueOf(body) },
      createMilestoneUseCasePorts(env),
    ),
  );
}

async function deleteMilestone(env: Env, projectId: string, milestoneId: string) {
  await deleteMilestoneUseCase({ projectId, milestoneId }, createMilestoneUseCasePorts(env));
}

/** The project's task categories, by name, with how many tasks each has. */
async function listTaskCategories(env: Env, projectId: string) {
  return presentTaskCategories(await listTaskCategoriesUseCase(projectId, createTaskCategoryUseCasePorts(env)));
}

type CategoryBody = { name?: string | null; color?: string | null };

async function createTaskCategory(env: Env, projectId: string, input: unknown) {
  const body = (input ?? {}) as CategoryBody;
  return presentTaskCategory(
    await createTaskCategoryUseCase(
      { projectId, name: body.name, color: body.color },
      createTaskCategoryUseCasePorts(env),
    ),
  );
}

async function updateTaskCategory(env: Env, projectId: string, categoryId: string, input: unknown) {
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

async function deleteTaskCategory(env: Env, projectId: string, categoryId: string) {
  await deleteTaskCategoryUseCase({ projectId, categoryId }, createTaskCategoryUseCasePorts(env));
}

/** The project's task templates, in their order. */
async function listTaskTemplates(env: Env, projectId: string) {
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

async function createTaskTemplate(env: Env, user: { id: string } | null, projectId: string, input: unknown) {
  return presentTaskTemplate(
    await createTaskTemplateUseCase(
      { projectId, userId: user?.id ?? null, ...templateInput(input) },
      createTaskTemplateUseCasePorts(env),
    ),
  );
}

async function updateTaskTemplate(env: Env, projectId: string, templateId: string, input: unknown) {
  return presentTaskTemplate(
    await updateTaskTemplateUseCase(
      { projectId, templateId, ...templateInput(input) },
      createTaskTemplateUseCasePorts(env),
    ),
  );
}

async function deleteTaskTemplate(env: Env, projectId: string, templateId: string) {
  await deleteTaskTemplateUseCase({ projectId, templateId }, createTaskTemplateUseCasePorts(env));
}

async function reorderTaskTemplates(env: Env, projectId: string, input: unknown) {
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

async function listSavedViews(env: Env, access: ViewAccess, projectId: string) {
  return presentSavedViews(await listSavedViewsUseCase({ projectId, actor: access }, createSavedViewUseCasePorts(env)));
}

async function createSavedView(env: Env, access: ViewAccess, projectId: string, input: unknown) {
  return presentSavedView(
    await createSavedViewUseCase({ projectId, actor: access, ...viewInput(input) }, createSavedViewUseCasePorts(env)),
  );
}

async function updateSavedView(env: Env, access: ViewAccess, projectId: string, viewId: string, input: unknown) {
  return presentSavedView(
    await updateSavedViewUseCase(
      { projectId, viewId, actor: access, ...viewInput(input) },
      createSavedViewUseCasePorts(env),
    ),
  );
}

async function deleteSavedView(env: Env, access: ViewAccess, projectId: string, viewId: string) {
  await deleteSavedViewUseCase({ projectId, viewId, actor: access }, createSavedViewUseCasePorts(env));
}

async function reorderSavedViews(env: Env, access: ViewAccess, projectId: string, input: unknown) {
  const body = (input ?? {}) as { shared?: unknown; ids?: unknown };
  return presentSavedViews(
    await reorderSavedViewsUseCase(
      { projectId, actor: access, shared: body.shared, ids: body.ids },
      createSavedViewUseCasePorts(env),
    ),
  );
}

/** The project export's manifest: its format, the app and schema it comes from, and the counts. */
async function projectExportManifest(env: Env, projectId: string) {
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
async function projectExportRows(env: Env, projectId: string, url: URL) {
  return projectExportRowsUseCase(
    {
      projectId,
      kind: url.searchParams.get("kind"),
      after: url.searchParams.get("after"),
      limit: limitParam(url),
    },
    createD1ProjectExportRepository(env),
  );
}
