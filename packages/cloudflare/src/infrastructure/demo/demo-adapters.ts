/**
 * The demo's adapters (no database): the same core ports as the SQL repositories, kept in memory. The composition
 * root (infrastructure/adapters.ts) picks them when no database is bound, so the use cases run unchanged.
 *
 * Two kinds:
 * - stores, which keep nothing: a write is accepted and dropped, a read finds nothing (a role check finds the
 *   person to be the owner of everything, as before members existed). A method not listed fails (`unstored`).
 * - sample read models, which read the sample data (sample-data.ts) for the pages that show it: projects, tasks,
 *   comments, dependencies, wiki pages, GitHub repositories and webhook endpoints. Only the reads that show the
 *   samples use them; a change goes to the store, which finds nothing to change, as it always did.
 */
import type { AccessFacts } from "@projectflare/core/application/usecases/access-policy";
import type { Attachment, AttachmentOwnerType } from "@projectflare/core/domain/attachment";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { defaultInstanceSettings } from "@projectflare/core/domain/instance";
import type { InstalledPlugin } from "@projectflare/core/domain/plugin";
import { projectExportKinds, type ProjectExportKind } from "@projectflare/core/domain/project-export";
import { defaultTaskStatuses, isOpenTaskIn } from "@projectflare/core/domain/task";
import type { AttachmentOwner, AttachmentRepository } from "@projectflare/core/ports/attachments";
import type { AuditLog } from "@projectflare/core/ports/audit";
import type { AutomationRepository } from "@projectflare/core/ports/automation";
import type { GitHubRepositoryStore } from "@projectflare/core/ports/github-repositories";
import type { GitHubSyncPorts } from "@projectflare/core/ports/github-sync";
import type { InboxRepository } from "@projectflare/core/ports/inbox";
import type { InstanceSettingsRepository, UsagePort } from "@projectflare/core/ports/instance";
import type { MemberRepository } from "@projectflare/core/ports/members";
import type { MilestoneRepository } from "@projectflare/core/ports/milestones";
import type { NotificationRepository } from "@projectflare/core/ports/notifications";
import type { PluginRepository } from "@projectflare/core/ports/plugins";
import type { ProjectExportRepository } from "@projectflare/core/ports/project-export";
import type { ProjectRepository } from "@projectflare/core/ports/projects";
import type { RecurrenceRepository } from "@projectflare/core/ports/recurrences";
import type { SavedViewRepository } from "@projectflare/core/ports/saved-views";
import type { EmailUserRepository } from "@projectflare/core/ports/sign-in";
import type { TaskCategoryRepository } from "@projectflare/core/ports/task-categories";
import type { TaskCollaborationRepository } from "@projectflare/core/ports/task-collaboration";
import type { TaskReferences } from "@projectflare/core/ports/task-flow";
import type { TaskTemplateRepository } from "@projectflare/core/ports/task-templates";
import type { TaskRepository } from "@projectflare/core/ports/tasks";
import type { UserRepository } from "@projectflare/core/ports/users";
import type { WebhookEndpointStore } from "@projectflare/core/ports/webhook-endpoints";
import type { WebhookEventRepository } from "@projectflare/core/ports/webhook-events";
import type { WikiRepository } from "@projectflare/core/ports/wiki";
import { emailUserId } from "../cloudflare/ids";
import {
  demoComments,
  demoDependencies,
  demoGitHubRepositories,
  demoProjects,
  demoTasks,
  demoWebhookEndpoints,
  demoWikiPages,
  demoWikiRevisions,
  demoWorkspaces,
} from "./sample-data";
import { unstored } from "./unstored";

// ---- Stores that keep nothing ------------------------------------------------------------------

export const demoTaskRepository = unstored<TaskRepository>({
  listByProjectId: async () => [],
  // No counters: the demo's lists are read whole, never by their changes.
  taskChangeState: async () => null,
  listChangedSince: async () => [],
  search: async () => [],
  listByProjectIds: async () => [],
  figuresByProject: async () => [],
  findById: async () => null,
  findByKey: async () => null,
  findByKeys: async () => [],
  count: async () => 0,
  treeAround: async () => [],
  listAround: async () => [],
  create: async () => ({ ok: true }),
  update: async () => true,
  treeVersion: async () => 0,
  taxonomyBelongsToProject: async () => true,
  listStatuses: async () => [],
  createStatus: async () => true,
  updateStatus: async () => {},
});

/** An import's tasks, written all at once: nothing is written. */
export const demoTaskWriter = { createMany: async () => ({ ok: true }) as const };

export const demoTaskReferences: TaskReferences = {
  projectOfTask: async () => null,
  categories: async () => [],
  milestones: async () => [],
  categoryIdByName: async () => null,
  milestoneIdByName: async () => null,
};

export const demoProjectRepository = unstored<ProjectRepository>({
  listUserWorkspaces: async () => [],
  createWorkspace: async () => {},
  deleteWorkspace: async () => {},
  listProjects: async () => [],
  findProject: async () => null,
  createProject: async () => {},
  deleteProject: async () => {},
  projectSlugTaken: async () => false,
  projectKeyTaken: async () => false,
  workspaceMemberIds: async () => [],
  updateProject: async () => {},
});

/** The organization of a sample project. */
export async function demoWorkspaceOfProject(projectId: string): Promise<string | null> {
  return demoProjects().find((project) => project.id === projectId)?.workspaceId ?? null;
}

/** Everybody is the owner of everything, as before members existed; nobody else is listed. */
export const demoMemberRepository = unstored<MemberRepository>({
  findWorkspace: async () => null,
  updateWorkspace: async () => {},
  countWorkspaceMembers: async () => 1,
  addFirstOwner: async () => {},
  findWorkspaceRole: async () => "owner",
  listUserWorkspaceRoles: async () => [],
  findProjectAccess: async () => ({ workspaceId: "ws_demo", workspaceRole: "owner", projectRole: "admin" }),
  listProjectAccess: async (projectIds) =>
    projectIds.map((projectId) => ({
      projectId,
      workspaceId: "ws_demo",
      workspaceRole: "owner",
      projectRole: "admin",
    })),
  findProjectIdOf: async () => null,
  listUserProjectRoles: async () => [],
  listWorkspaceMembers: async () => [],
  listMemberProjects: async () => [],
  findWorkspaceMember: async () => null,
  findUserByEmail: async () => null,
  countOwners: async () => 1,
  addWorkspaceMember: async () => {},
  deleteWorkspaceMembership: async () => {},
  setWorkspaceRole: async () => {},
  removeWorkspaceMember: async () => {},
  listProjectMemberships: async () => [],
  listProjectRolesOf: async () => [],
  setProjectRole: async () => {},
  removeProjectMember: async () => {},
  listOpenInvitations: async () => [],
  listOpenInvitationsForEmail: async () => [],
  findInvitation: async () => null,
  findInvitationByTokenHash: async () => null,
  createInvitation: async () => {},
  renewInvitation: async () => {},
  revokeInvitation: async () => {},
  markInvitationAccepted: async () => {},
});

/**
 * What the access policy reads in the demo: everything is open to everyone. Every person owns the sample
 * organization and is admin of every project, and every task, page or file is found in the sample project.
 */
export const demoAccessFacts: AccessFacts = {
  findWorkspaceRole: async () => "owner",
  listUserWorkspaceRoles: async () => [{ workspaceId: "ws_demo", role: "owner" }],
  findProjectAccess: async () => ({ workspaceId: "ws_demo", workspaceRole: "owner", projectRole: "admin" }),
  listProjectAccess: async (projectIds) =>
    projectIds.map((projectId) => ({
      projectId,
      workspaceId: "ws_demo",
      workspaceRole: "owner",
      projectRole: "admin",
    })),
  findProjectIdOf: async () => "prj_launch",
  listUserProjectRoles: async () => [],
};

export const demoInstanceSettings: InstanceSettingsRepository = {
  read: async () => defaultInstanceSettings,
  readFresh: async () => defaultInstanceSettings,
  save: async () => {
    throw new ApplicationError("database_required", 503);
  },
};

export const demoUsage: UsagePort = {
  countProjects: async () => 0,
  countMembers: async () => 0,
  storageBytes: async () => 0,
  countOwnedWorkspaces: async () => 0,
};

export const demoAuditLog: AuditLog = { record: async () => {} };

/** Users are not kept: a person's id comes from their email, the same on every request. */
const demoUserRepository = unstored<UserRepository>({
  findById: async () => null,
  // The demo's user owns everything already (demoMemberRepository): there is nothing to admit.
  recordSignIn: async (input) => ({ ...input, id: await emailUserId(input.email), belongsToOrganization: true }),
});

export const demoEmailUserRepository = unstored<EmailUserRepository>({
  recordSignIn: demoUserRepository.recordSignIn,
});

const memoryAttachments = new Map<string, Attachment>();

/** Attachments are kept in this isolate's memory, on the sample tasks and pages. */
export const demoAttachmentRepository = unstored<AttachmentRepository>({
  findOwner: async (ownerType, ownerId) => demoOwner(ownerType, ownerId),
  create: async (attachment) => {
    memoryAttachments.set(attachment.id, attachment);
  },
  delete: async (id) => {
    memoryAttachments.delete(id);
  },
  listForOwner: async (ownerType, ownerId) =>
    [...memoryAttachments.values()].filter(
      (attachment) => attachment.ownerType === ownerType && attachment.ownerId === ownerId,
    ),
  findById: async (id) => memoryAttachments.get(id) ?? null,
});

function demoOwner(ownerType: AttachmentOwnerType, ownerId: string): AttachmentOwner | null {
  if (ownerType === "task" && ownerId.startsWith("tsk_")) return { workspaceId: "ws_demo", projectId: "prj_launch" };
  if (ownerType === "wiki_page" && ownerId.startsWith("wiki_"))
    return { workspaceId: "ws_demo", projectId: "prj_launch" };
  return null;
}

/** The built-in demo plugin, installed in every organization; turning it on or off is answered, not kept. */
export const demoPluginRepository = unstored<PluginRepository>({
  listInstalled: async (workspaceId) => demoInstalledPlugins(workspaceId),
  findInstalled: async (workspaceId, pluginId) =>
    demoInstalledPlugins(workspaceId).find((plugin) => plugin.pluginId === pluginId) ?? null,
  install: async (input) => ({
    workspaceId: input.workspaceId,
    pluginId: input.pluginId,
    version: input.version,
    enabled: input.enabled,
    capabilitiesJson: JSON.stringify(input.approvedCapabilities),
    settingsJson: input.settings ? JSON.stringify(input.settings) : null,
    installedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }),
  setEnabled: async (workspaceId, pluginId, enabled) => {
    const existing = demoInstalledPlugins(workspaceId).find((plugin) => plugin.pluginId === pluginId);
    if (!existing) return null;
    return { ...existing, enabled, updatedAt: new Date().toISOString() };
  },
});

function demoInstalledPlugins(workspaceId: string): InstalledPlugin[] {
  return [
    {
      workspaceId,
      pluginId: "projectflare-demo-plugin",
      version: "0.1.0",
      enabled: true,
      capabilitiesJson: JSON.stringify(["routes:register", "hooks.lifecycle:register", "storage:kv"]),
      settingsJson: JSON.stringify({ mode: "demo" }),
      installedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];
}

export const demoInboxRepository = unstored<InboxRepository>({
  findTask: async () => null,
  listAudience: async () => [],
  create: async () => {},
  list: async () => [],
  countUnread: async () => 0,
  find: async () => null,
  setRead: async () => {},
  markAllRead: async () => 0,
});

export const demoNotificationRepository = unstored<NotificationRepository>({
  listChannels: async () => [],
  createChannel: async () => {},
  deleteChannel: async () => false,
  listNotifications: async () => [],
  createNotification: async () => {},
});

export const demoMilestoneRepository = unstored<MilestoneRepository>({
  list: async () => [],
  create: async () => true,
  update: async () => true,
  deleteAndDetachTasks: async () => {},
});

export const demoTaskCategoryRepository = unstored<TaskCategoryRepository>({
  list: async () => [],
  create: async () => true,
  update: async () => true,
  deleteAndDetachTasksAndTemplates: async () => {},
});

export const demoTaskTemplateRepository = unstored<TaskTemplateRepository>({
  list: async () => [],
  create: async () => true,
  update: async () => {},
  delete: async () => {},
  reorder: async () => {},
  categoryExists: async () => false,
});

export const demoSavedViewRepository = unstored<SavedViewRepository>({
  listOwnAndShared: async () => [],
  find: async () => null,
  create: async () => true,
  update: async () => true,
  delete: async () => {},
  reorder: async () => {},
});

export const demoRecurrenceRepository = unstored<RecurrenceRepository>({
  list: async () => [],
  findById: async () => null,
  create: async () => {},
  update: async () => {},
  delete: async () => {},
  pause: async () => {},
  resume: async () => {},
  pauseForTemplate: async () => {},
  listRuns: async () => [],
  count: async () => 0,
  listDue: async () => [],
  milestoneExists: async () => false,
  findByTask: async () => null,
});

export const demoWikiRepository = unstored<WikiRepository>({
  listPageTree: async () => [],
  listPagePlaces: async () => [],
  searchPages: async () => [],
  findPage: async () => null,
  takenSlugs: async () => [],
  createPage: async () => "created" as const,
  arrangePages: async () => {},
  updatePage: async () => "saved",
  findRevision: async () => null,
  listRevisions: async () => [],
});

export const demoTaskCollaborationRepository = unstored<TaskCollaborationRepository>({
  listProjectDependencies: async () => [],
  listProjectDependencyEdges: async () => [],
  listTaskDependencies: async () => [],
  listDependenciesAround: async () => [],
  dependencyVersion: async () => 0,
  createDependency: async () => true,
  findTaskProjectId: async () => null,
  listComments: async () => [],
  createComment: async () => {},
  findComment: async () => null,
  updateComment: async () => {},
  findTaskNotificationTarget: async () => null,
});

export const demoWebhookEndpointStore = unstored<WebhookEndpointStore>({
  listByProject: async () => [],
  delete: async () => false,
  create: async () => {},
});

export const demoWebhookEventRepository = unstored<WebhookEventRepository>({
  find: async () => null,
  insertOnce: async () => ({ event: null, repeat: false }),
  transition: async () => false,
  listByProject: async () => [],
  listBySource: async () => [],
  listOldest: async () => [],
  trimEndpoint: async () => {},
  deleteReceivedBefore: async () => {},
  deleteWithoutEndpoint: async () => {},
  deleteByEndpoint: async () => {},
});

export const demoGitHubRepositoryStore = unstored<GitHubRepositoryStore>({
  listRepositories: async () => [],
  ensureIntegration: async () => "github_integration_demo",
  upsertRepository: async () => true,
  projectInWorkspace: async () => true,
  heldElsewhere: async () => null,
  recordedHere: async () => false,
  deleteRepository: async () => false,
  linkProjectRepository: async () => {},
  findWebhook: async () => null,
});

export const demoGitHubIssueLinks = unstored<GitHubSyncPorts["issueLinks"]>({
  find: async () => null,
  claim: async () => true,
  release: async () => {},
  link: async () => {},
  markApplied: async () => {},
});

export const demoGitHubComments = unstored<GitHubSyncPorts["comments"]>({
  createGitHubComment: async () => false,
  updateGitHubComment: async () => {},
  deleteGitHubComment: async () => {},
});

export const demoProjectExportRepository: ProjectExportRepository = {
  rows: async () => [],
  counts: async () =>
    Object.fromEntries(projectExportKinds.map((kind) => [kind, 0])) as Record<ProjectExportKind, number>,
};

/** Nothing is recorded, so a saved change has no outbox row to send (the answers of the outbox's port). */
export const demoOutboxAnswers = {
  idOf: (_events: unknown[]): string | null => null,
  find: async () => null,
  listDue: async (): Promise<string[]> => [],
  deleteProcessedBefore: async () => {},
};

/** A task change is not saved: the answer echoes the change. */
export async function echoTaskChange(taskId: string, change: { status?: unknown; progress?: unknown }) {
  const progress =
    typeof change.progress === "number" ? Math.min(100, Math.max(0, Math.round(change.progress))) : undefined;
  return { id: taskId, status: typeof change.status === "string" ? change.status : undefined, progress };
}

/** No rules, so the crons find nothing to do. */
export const demoAutomationRepository = unstored<AutomationRepository>({
  hasEnabledRules: async () => false,
  deleteBudgetsBefore: async () => {},
  listStalledRuns: async () => [],
  listOverdueTasks: async () => [],
});

export const demoQueueFailures = { recordFailure: async () => {}, recordDeadLetter: async () => {} };

// ---- Sample read models ------------------------------------------------------------------------

/** The sample organization, its project and their tasks, as the pages that list them read them. */
export const sampleProjectRepository = unstored<ProjectRepository>({
  ...demoProjectRepository,
  listUserWorkspaces: async () => demoWorkspaces().map((workspace) => ({ ...workspace, myRole: "owner" as const })),
  listProjects: async (workspaceId) =>
    workspaceId ? demoProjects().filter((project) => project.workspaceId === workspaceId) : demoProjects(),
  findProject: async (projectId) => demoProjects().find((project) => project.id === projectId) ?? null,
});

export const sampleTaskRepository = unstored<TaskRepository>({
  ...demoTaskRepository,
  listByProjectId: async (projectId) =>
    demoTasks()
      .filter((task) => task.projectId === projectId)
      .map((task) => ({ ...task, description: null })),
  // The lists across projects show the samples as they are, whoever they are assigned to.
  listByProjectIds: async (projectIds) => demoTasks().filter((task) => projectIds.includes(task.projectId)),
  // The samples' open ones, against the statuses a project starts with.
  figuresByProject: async (projectIds, today) => {
    const statuses = defaultTaskStatuses();
    const figures = new Map<string, { projectId: string; open: number; overdue: number }>();
    for (const task of demoTasks()) {
      if (!projectIds.includes(task.projectId) || !isOpenTaskIn(task, statuses)) continue;
      const figure = figures.get(task.projectId) ?? { projectId: task.projectId, open: 0, overdue: 0 };
      figure.open++;
      if (task.dueOn && task.dueOn.slice(0, 10) < today) figure.overdue++;
      figures.set(task.projectId, figure);
    }
    return [...figures.values()];
  },
  // The samples are few: every one of the project's, which holds every part of its tree.
  treeAround: async (projectId) => demoTasks().filter((task) => task.projectId === projectId),
  listAround: async (projectId, { ids, childrenOf }) =>
    demoTasks()
      .filter((task) => task.projectId === projectId && (ids.includes(task.id) || task.parentTaskId === childrenOf))
      .map((task) => ({ ...task, description: null })),
  findById: async (id) => demoTasks().find((task) => task.id === id) ?? null,
  findByKey: async (_workspaceId, projectKey, number) =>
    demoTasks().find((task) => task.taskKey?.toUpperCase() === `${projectKey}-${number}`.toUpperCase()) ?? null,
  findByKeys: async (_workspaceId, keys) => {
    const wanted = new Set(keys.map(({ key, number }) => `${key}-${number}`));
    return demoTasks()
      .filter((task) => task.taskKey && wanted.has(task.taskKey.toUpperCase()))
      .map((task) => ({ ...task, description: null }));
  },
});

export const sampleTaskCollaborationRepository = unstored<TaskCollaborationRepository>({
  ...demoTaskCollaborationRepository,
  // Every sample dependency, whichever project is asked for.
  listProjectDependencies: async () => demoDependencies().filter((dependency) => dependency.taskId.startsWith("tsk_")),
  listProjectDependencyEdges: async () =>
    demoDependencies()
      .filter((dependency) => dependency.taskId.startsWith("tsk_"))
      .map(({ taskId, dependsOnTaskId }) => ({ taskId, dependsOnTaskId })),
  listTaskDependencies: async (taskId) => demoDependencies().filter((dependency) => dependency.taskId === taskId),
  listDependenciesAround: async (taskId) =>
    demoDependencies().filter((dependency) => dependency.taskId === taskId || dependency.dependsOnTaskId === taskId),
  // The first page only: the samples have no older comments.
  listComments: async (taskId, { limit, before }) => (before ? [] : demoComments(taskId).slice(0, limit)),
});

export const sampleWikiRepository = unstored<WikiRepository>({
  ...demoWikiRepository,
  listPageTree: async (projectId) =>
    demoWikiPages(projectId).map(({ id, parentPageId, title, revision }) => ({ id, parentPageId, title, revision })),
  findPage: async (pageId) => demoWikiPages("prj_launch").find((page) => page.id === pageId) ?? null,
  findRevision: async (pageId, revisionId) =>
    demoWikiRevisions(pageId).find((revision) => revision.id === revisionId) ?? null,
  listRevisions: async (pageId) => demoWikiRevisions(pageId).map(({ bodyMarkdown: _body, ...summary }) => summary),
});

export const sampleGitHubRepositoryStore = unstored<GitHubRepositoryStore>({
  ...demoGitHubRepositoryStore,
  listRepositories: async (workspaceId) => demoGitHubRepositories(workspaceId),
});

export const sampleWebhookEndpointStore = unstored<WebhookEndpointStore>({
  ...demoWebhookEndpointStore,
  listByProject: async (projectId) => demoWebhookEndpoints(projectId),
});
