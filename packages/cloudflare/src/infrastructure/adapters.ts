/**
 * The composition root's choice of adapters. With a database bound (D1, PostgreSQL through Hyperdrive, or env.SQL)
 * the use cases get the SQL repositories; without one (the demo, `wrangler dev` without D1) the demo's in-memory
 * adapters (demo/demo-adapters.ts), which implement the same core ports. Presentation builds its use cases' ports
 * only from here, so no route asks whether there is a database, and the use cases run the same either way.
 *
 * Three kinds of factory:
 * - the same port either way (`createTaskUseCasePorts`, ...): a store that keeps nothing in the demo;
 * - a read model (`create...ReadPorts`): the pages that show the demo's sample data read through it. With a database
 *   it is the same port as the store's;
 * - a feature the demo does not have (`... | null`): null in the demo, where the route answers as it always did
 *   (nothing to show, or a refusal).
 */
import type { AccessFacts } from "@projectflare/core/application/usecases/access-policy";
import { ApplicationError } from "@projectflare/core/domain/errors";
import type { GenericWebhookPorts, GenericWebhookTaskInput } from "@projectflare/core/ports/generic-webhook";
import type { GitHubRepositoryUseCasePorts } from "@projectflare/core/ports/github-repositories";
import type {
  GitHubNotificationInput,
  GitHubSyncPorts,
  GitHubTaskCreateInput,
  GitHubTaskPatch,
} from "@projectflare/core/ports/github-sync";
import type { Clock } from "@projectflare/core/ports/clock";
import type { EmailSignInPorts } from "@projectflare/core/ports/sign-in";
import type { BulkTaskUpdatePorts, TaskFlowPorts, TaskUpdateRequest } from "@projectflare/core/ports/task-flow";
import type { Task } from "@projectflare/core/domain/task";
import type { TaskCollaborationRepository } from "@projectflare/core/ports/task-collaboration";
import type { TaskHistoryRepository } from "@projectflare/core/ports/task-history";
import type { WebhookEventRepository } from "@projectflare/core/ports/webhook-events";
import { type Env, isDevelopmentMode } from "./cloudflare/env";
import { newUserId } from "./cloudflare/ids";
import { createPluginCatalog, createPluginRuntime as createBuiltInPluginRuntime } from "./cloudflare/plugins/builtin";
import { createSystemUpdatePorts as createSqlSystemUpdatePorts } from "./cloudflare/system-update/system-update-ports";
import { hasDatabase } from "./database/database";
import { findLearnedAccessConfig as findSqlLearnedAccessConfig } from "./database/repositories/access-settings-repository";
import { createAnnouncementPorts as createSqlAnnouncementPorts } from "./database/repositories/announcement-repository";
import { createApiTokenUseCasePorts as createSqlApiTokenUseCasePorts } from "./database/repositories/api-token-repository";
import { createAttachmentUseCasePorts as createSqlAttachmentUseCasePorts } from "./database/repositories/attachment-repository";
import {
  createAuditLogReaderRepository as createSqlAuditLogReaderRepository,
  createAuditScopesRepository as createSqlAuditScopesRepository,
  createD1AuditLog as createSqlAuditLog,
} from "./database/repositories/audit-log-repository";
import { createD1AutomationRepository as createSqlAutomationRepository } from "./database/repositories/automation-repository";
import { restoreInProgress } from "./database/repositories/backup-repository";
import { createGenericWebhookPorts as createSqlGenericWebhookPorts } from "./database/repositories/generic-webhook-adapter";
import {
  createGitHubLinkedProjectRepository as createSqlGitHubLinkedProjectRepository,
  createGitHubRepositoryUseCasePorts as createSqlGitHubRepositoryUseCasePorts,
  createGitHubWebhookTargetRepository as createSqlGitHubWebhookTargetRepository,
} from "./database/repositories/github-repository";
import { createGitHubSyncPorts as createSqlGitHubSyncPorts } from "./database/repositories/github-sync-adapter";
import {
  createInboxFollowUpPorts as createSqlInboxFollowUpPorts,
  createInboxUseCasePorts as createSqlInboxUseCasePorts,
} from "./database/repositories/inbox-repository";
import {
  createInstanceSettingsRepository as createSqlInstanceSettingsRepository,
  createUsageRepository as createSqlUsageRepository,
} from "./database/repositories/instance-settings-repository";
import {
  createD1MemberRepository as createSqlMemberRepository,
  createMemberUseCasePorts as createSqlMemberUseCasePorts,
} from "./database/repositories/member-repository";
import { createMilestoneUseCasePorts as createSqlMilestoneUseCasePorts } from "./database/repositories/milestone-repository";
import { createNotificationUseCasePorts as createSqlNotificationUseCasePorts } from "./database/repositories/notification-repository";
import { createOnboardingPorts as createSqlOnboardingPorts } from "./database/repositories/onboarding-repository";
import { createOutboxRepository as createSqlOutboxRepository } from "./database/repositories/outbox-repository";
import { createPluginRepository as createSqlPluginRepository } from "./database/repositories/plugin-repository";
import { createD1ProjectExportRepository as createSqlProjectExportRepository } from "./database/repositories/project-export-repository";
import {
  createProjectScopeRepository as createSqlProjectScopeRepository,
  createProjectUseCasePorts as createSqlProjectUseCasePorts,
} from "./database/repositories/project-repository";
import { createQueueFailureRepository as createSqlQueueFailureRepository } from "./database/repositories/queue-failure-repository";
import { createRecurrenceUseCasePorts as createSqlRecurrenceUseCasePorts } from "./database/repositories/recurrence-repository";
import { createSavedViewUseCasePorts as createSqlSavedViewUseCasePorts } from "./database/repositories/saved-view-repository";
import { createTaskCategoryUseCasePorts as createSqlTaskCategoryUseCasePorts } from "./database/repositories/task-category-repository";
import {
  createD1TaskCollaborationRepository as createSqlTaskCollaborationRepository,
  createTaskCollaborationUseCasePorts as createSqlTaskCollaborationUseCasePorts,
} from "./database/repositories/task-collaboration-repository";
import {
  createD1AutomationRuleRepository as createSqlAutomationRuleRepository,
  createD1TaskHistoryRepository as createSqlTaskHistoryRepository,
} from "./database/repositories/task-history-repository";
import { createTaskImportPorts as createSqlTaskImportPorts } from "./database/repositories/task-import-repository";
import { createTaskReferencePorts as createSqlTaskReferencePorts } from "./database/repositories/task-metadata";
import {
  createD1TaskRepository as createSqlTaskRepository,
  createTaskUseCasePorts as createSqlTaskUseCasePorts,
} from "./database/repositories/task-repository";
import { createTaskTemplateUseCasePorts as createSqlTaskTemplateUseCasePorts } from "./database/repositories/task-template-ports";
import {
  createEmailUserRepository as createSqlEmailUserRepository,
  createUserUseCasePorts as createSqlUserUseCasePorts,
} from "./database/repositories/user-repository";
import { createWebhookEndpointUseCasePorts as createSqlWebhookEndpointUseCasePorts } from "./database/repositories/webhook-endpoint-repository";
import { createWebhookEventRepository as createSqlWebhookEventRepository } from "./database/repositories/webhook-event-repository";
import { createWikiUseCasePorts as createSqlWikiUseCasePorts } from "./database/repositories/wiki-repository";
import * as demo from "./demo/demo-adapters";
import { unstored } from "./demo/unstored";

// The same adapter with or without a database (a backup, diagnostics): without one it fails as it always did.
export { createBackupRepository, createRestorePorts } from "./database/repositories/backup-repository";
export { createDiagnosticsRepository } from "./database/repositories/diagnostics-repository";

/** The SQL adapter with a database, the demo's without one. */
function pick<T>(env: Env, sql: (env: Env) => T, inMemory: () => T): T {
  return hasDatabase(env) ? sql(env) : inMemory();
}

/** A feature the demo does not have: null without a database. */
function stored<T>(env: Env, sql: (env: Env) => T): T | null {
  return hasDatabase(env) ? sql(env) : null;
}

/**
 * The demo's adapters serve a development Worker only: a deployed Worker without its database (a lost binding) is
 * broken, not a demo, and answering from the samples would drop what is saved (503 `database_required`).
 */
export function refuseDemoOnDeployedWorker(env: Env) {
  if (!hasDatabase(env) && !isDevelopmentMode(env)) throw new ApplicationError("database_required", 503);
}

// ---- Instance, limits, audit -------------------------------------------------------------------

export const createInstanceSettingsRepository = (env: Env) =>
  pick(env, createSqlInstanceSettingsRepository, () => demo.demoInstanceSettings);

/** What a read-only check reads (manage-instance.ts runInstanceCommand, instanceWritableUseCase). */
export const instanceStatePorts = (env: Env) => ({ settings: createInstanceSettingsRepository(env) });

export const createUsageRepository = (env: Env) => pick(env, createSqlUsageRepository, () => demo.demoUsage);

/** What LimitPolicy reads, for a use case's ports. */
export const createLimitPorts = (env: Env) => ({
  settings: createInstanceSettingsRepository(env),
  usage: createUsageRepository(env),
});

export const createD1AuditLog = (env: Env, clock?: Clock) =>
  pick(
    env,
    (env) => createSqlAuditLog(env, clock),
    () => demo.demoAuditLog,
  );

/** The audit log's pages and the organizations an audited route touches: no audit log in the demo. */
export const createAuditLogReaderRepository = (env: Env) => stored(env, createSqlAuditLogReaderRepository);
export const createAuditScopesRepository = (env: Env) => stored(env, createSqlAuditScopesRepository);

// ---- Sign-in, members, access ------------------------------------------------------------------

/** The Access application an earlier version learned from the first sign-in: none in the demo. */
export const findLearnedAccessConfig = (env: Env) =>
  hasDatabase(env) ? findSqlLearnedAccessConfig(env) : Promise.resolve(null);

/** A sign-in by email (Cloudflare Access or the development user). The demo keeps no users: nobody is recorded. */
export function createEmailSignInPorts(env: Env): EmailSignInPorts {
  return pick(
    env,
    (env) => ({
      settings: createSqlInstanceSettingsRepository(env),
      restores: { inProgress: () => restoreInProgress(env) },
      users: createSqlEmailUserRepository(env),
      userIds: { create: newUserId },
      members: createSqlMemberUseCasePorts(env),
      audit: createSqlAuditLog(env),
    }),
    () => ({
      settings: demo.demoInstanceSettings,
      restores: { inProgress: async () => false },
      users: demo.demoEmailUserRepository,
      userIds: { create: newUserId },
      members: createMemberUseCasePorts(env),
      audit: demo.demoAuditLog,
    }),
  );
}

export const createMemberRepository = (env: Env) =>
  pick(env, createSqlMemberRepository, () => demo.demoMemberRepository);

export const createMemberUseCasePorts = (env: Env) =>
  pick(env, createSqlMemberUseCasePorts, () => ({
    ...createSqlMemberUseCasePorts(env),
    members: demo.demoMemberRepository,
    limits: createLimitPorts(env),
  }));

/** What the access policy reads about the caller: in the demo everything is open to everyone. */
export const createAccessFacts = (env: Env): AccessFacts =>
  pick<AccessFacts>(env, createSqlMemberRepository, () => demo.demoAccessFacts);

/** Changing one's own profile: no users are kept in the demo. */
export const createUserUseCasePorts = (env: Env) => stored(env, createSqlUserUseCasePorts);

// ---- Projects and tasks ------------------------------------------------------------------------

export const createProjectUseCasePorts = (env: Env) =>
  pick(env, createSqlProjectUseCasePorts, () => ({
    ...createSqlProjectUseCasePorts(env),
    projects: demo.demoProjectRepository,
    limits: createLimitPorts(env),
  }));

/** The organizations and projects as their pages list them: the sample organization and project in the demo. */
export const createProjectReadPorts = (env: Env) =>
  pick(env, createSqlProjectUseCasePorts, () => ({
    ...createProjectUseCasePorts(env),
    projects: demo.sampleProjectRepository,
  }));

export const createProjectScopeRepository = (env: Env) =>
  pick(env, createSqlProjectScopeRepository, () => ({ workspaceOfProject: demo.demoWorkspaceOfProject }));

export const createTaskUseCasePorts = (env: Env) =>
  pick(env, createSqlTaskUseCasePorts, () => ({ ...createSqlTaskUseCasePorts(env), tasks: demo.demoTaskRepository }));

/** Tasks as the lists, figures and a task's page read them: the sample tasks in the demo. */
export const createTaskReadPorts = (env: Env) =>
  pick(env, createSqlTaskUseCasePorts, () => ({ ...createSqlTaskUseCasePorts(env), tasks: demo.sampleTaskRepository }));

/**
 * How a task is changed: `save` changes a stored task (the task flow). The demo saves nothing: a change is answered by
 * echoing it.
 */
export function createTaskChangePorts<T>(
  env: Env,
  save: (taskId: string, request: TaskUpdateRequest) => Promise<T>,
): {
  updateTask(taskId: string, request: TaskUpdateRequest): Promise<T | Awaited<ReturnType<typeof demo.echoTaskChange>>>;
} {
  type Change = (
    taskId: string,
    request: TaskUpdateRequest,
  ) => Promise<T | Awaited<ReturnType<typeof demo.echoTaskChange>>>;
  return {
    updateTask: pick<Change>(
      env,
      () => save,
      () => demo.echoTaskChange,
    ),
  };
}

/**
 * How several tasks are changed at once (`BulkTaskUpdatePorts`): read and written together where they are stored,
 * through the task flow `store` gives; echoed in the demo, where every task is the project's.
 */
export function createBulkTaskUpdatePorts<T>(
  env: Env,
  store: () => { flow: TaskFlowPorts; present(task: Task): T },
): BulkTaskUpdatePorts<T | Awaited<ReturnType<typeof demo.echoTaskChange>>> {
  return pick<BulkTaskUpdatePorts<T | Awaited<ReturnType<typeof demo.echoTaskChange>>>>(
    env,
    (env) => ({ store: { ...store(), tasks: createSqlTaskRepository(env) }, echo: demo.echoTaskChange }),
    () => ({ store: null, echo: demo.echoTaskChange }),
  );
}

export const createTaskReferencePorts = (env: Env) =>
  pick(env, createSqlTaskReferencePorts, () => demo.demoTaskReferences);

export const createTaskImportPorts = (env: Env) =>
  pick(env, createSqlTaskImportPorts, () => ({
    ...createSqlTaskImportPorts(env),
    people: { listProjectMembers: async () => [] },
    writer: demo.demoTaskWriter,
    existing: { keysNumbered: async () => [], titled: async () => [] },
    audit: demo.demoAuditLog,
    workspaceOf: demo.demoWorkspaceOfProject,
    countImported: async () => 0,
    importActors: async () => [],
    finishedBy: async () => null,
  }));

export const createTaskCollaborationUseCasePorts = (env: Env) =>
  pick(env, createSqlTaskCollaborationUseCasePorts, () => ({
    ...createSqlTaskCollaborationUseCasePorts(env),
    collaboration: demo.demoTaskCollaborationRepository,
  }));

/** A task's comments and dependencies as their lists read them: the sample ones in the demo. */
export const createTaskCollaborationReadPorts = (env: Env) =>
  pick(env, createSqlTaskCollaborationUseCasePorts, () => ({
    ...createSqlTaskCollaborationUseCasePorts(env),
    collaboration: demo.sampleTaskCollaborationRepository,
  }));

/** A task's comments and recorded changes: the sample comments in the demo, which records no changes. */
type TaskTimelinePorts = {
  comments: Pick<TaskCollaborationRepository, "listComments">;
  history: TaskHistoryRepository | null;
};
export const createTaskTimelinePorts = (env: Env): TaskTimelinePorts =>
  pick<TaskTimelinePorts>(
    env,
    (env) => ({ comments: createSqlTaskCollaborationRepository(env), history: createSqlTaskHistoryRepository(env) }),
    () => ({ comments: demo.sampleTaskCollaborationRepository, history: null }),
  );

/** Task history, flow metrics and automation rules: not recorded in the demo. */
export const createTaskHistoryRepository = (env: Env) => stored(env, createSqlTaskHistoryRepository);
export const createAutomationRuleRepository = (env: Env) => stored(env, createSqlAutomationRuleRepository);

export const createMilestoneUseCasePorts = (env: Env) =>
  pick(env, createSqlMilestoneUseCasePorts, () => ({
    ...createSqlMilestoneUseCasePorts(env),
    milestones: demo.demoMilestoneRepository,
  }));

export const createTaskCategoryUseCasePorts = (env: Env) =>
  pick(env, createSqlTaskCategoryUseCasePorts, () => ({
    ...createSqlTaskCategoryUseCasePorts(env),
    categories: demo.demoTaskCategoryRepository,
  }));

export const createTaskTemplateUseCasePorts = (env: Env) =>
  pick(env, createSqlTaskTemplateUseCasePorts, () => ({
    ...createSqlTaskTemplateUseCasePorts(env),
    templates: demo.demoTaskTemplateRepository,
    recurrences: demo.demoRecurrenceRepository,
  }));

export const createSavedViewUseCasePorts = (env: Env) =>
  pick(env, createSqlSavedViewUseCasePorts, () => ({
    ...createSqlSavedViewUseCasePorts(env),
    views: demo.demoSavedViewRepository,
  }));

export const createRecurrenceUseCasePorts = (env: Env) =>
  pick(env, createSqlRecurrenceUseCasePorts, () => ({
    ...createSqlRecurrenceUseCasePorts(env),
    recurrences: demo.demoRecurrenceRepository,
    templates: demo.demoTaskTemplateRepository,
    // No members to check an assignee against.
    members: null,
  }));

export const createD1ProjectExportRepository = (env: Env) =>
  pick(env, createSqlProjectExportRepository, () => demo.demoProjectExportRepository);

export const createAttachmentUseCasePorts = (env: Env) =>
  pick(env, createSqlAttachmentUseCasePorts, () => ({
    ...createSqlAttachmentUseCasePorts(env),
    attachments: demo.demoAttachmentRepository,
    limits: createLimitPorts(env),
  }));

// ---- Wiki --------------------------------------------------------------------------------------

export const createWikiUseCasePorts = (env: Env) =>
  pick(env, createSqlWikiUseCasePorts, () => ({ ...createSqlWikiUseCasePorts(env), wiki: demo.demoWikiRepository }));

/** The wiki as its pages read it: the sample page and revision in the demo. */
export const createWikiReadPorts = (env: Env) =>
  pick(env, createSqlWikiUseCasePorts, () => ({ ...createSqlWikiUseCasePorts(env), wiki: demo.sampleWikiRepository }));

// ---- Notifications, inbox, follow-up work ------------------------------------------------------

export const createNotificationUseCasePorts = (env: Env) =>
  pick(env, createSqlNotificationUseCasePorts, () => ({
    ...createSqlNotificationUseCasePorts(env),
    notifications: demo.demoNotificationRepository,
  }));

export const createInboxUseCasePorts = (env: Env) =>
  pick(env, createSqlInboxUseCasePorts, () => ({
    ...createSqlInboxUseCasePorts(env),
    inbox: demo.demoInboxRepository,
  }));

export const createInboxFollowUpPorts = (env: Env) =>
  pick(env, createSqlInboxFollowUpPorts, () => ({ ...createInboxUseCasePorts(env), exists: async () => false }));

export const createOutboxRepository = (env: Env) =>
  pick(env, createSqlOutboxRepository, () =>
    unstored<ReturnType<typeof createSqlOutboxRepository>>(demo.demoOutboxAnswers),
  );

export const createD1AutomationRepository = (env: Env) =>
  pick(env, createSqlAutomationRepository, () => demo.demoAutomationRepository);

export const createQueueFailureRepository = (env: Env) =>
  pick(env, createSqlQueueFailureRepository, () => demo.demoQueueFailures);

/** Sending a notification to a project (its feed and channels): the demo sends none. */
export const createProjectNotificationPorts = (env: Env) => stored(env, createSqlNotificationUseCasePorts);

/** Where a new comment is announced (inboxes, the project's channels): nowhere in the demo. */
export const createCommentNotifyPorts = (env: Env) =>
  stored(env, (env) => ({ inbox: createSqlInboxUseCasePorts(env), project: createSqlNotificationUseCasePorts(env) }));

export const createAnnouncementPorts = (env: Env) => stored(env, createSqlAnnouncementPorts);
export const createOnboardingPorts = (env: Env) => stored(env, createSqlOnboardingPorts);

// ---- Plugins -----------------------------------------------------------------------------------

export const createPluginRepository = (env: Env) =>
  pick(env, createSqlPluginRepository, () => demo.demoPluginRepository);

/** The built-in plugins' runtime; the demo keeps no hook events or plugin storage. */
export const createPluginRuntime = (env: Env) =>
  pick(env, createBuiltInPluginRuntime, () => ({ ...createBuiltInPluginRuntime(env), dispatchHook: async () => {} }));

/** The plugin use cases' ports: the built-in catalog, the installed plugins and their runtime. */
export function createPluginPorts(env: Env) {
  return {
    catalog: createPluginCatalog(),
    plugins: createPluginRepository(env),
    runtime: createPluginRuntime(env),
  };
}

// ---- Webhooks and GitHub -----------------------------------------------------------------------

export const createWebhookEventRepository = (env: Env): WebhookEventRepository =>
  pick(env, createSqlWebhookEventRepository, () => demo.demoWebhookEventRepository);

export const createWebhookEndpointUseCasePorts = (env: Env) =>
  pick(env, createSqlWebhookEndpointUseCasePorts, () => ({
    ...createSqlWebhookEndpointUseCasePorts(env),
    webhookEndpoints: demo.demoWebhookEndpointStore,
    webhookEvents: demo.demoWebhookEventRepository,
  }));

/** A project's webhook endpoints as their list reads them: the sample endpoint in the demo. */
export const createWebhookEndpointReadPorts = (env: Env) =>
  pick(env, createSqlWebhookEndpointUseCasePorts, () => ({
    ...createWebhookEndpointUseCasePorts(env),
    webhookEndpoints: demo.sampleWebhookEndpointStore,
  }));

export function createGenericWebhookPorts(
  env: Env,
  createTask: (input: GenericWebhookTaskInput) => Promise<Task>,
  clock?: Clock,
): GenericWebhookPorts {
  const ports = createSqlGenericWebhookPorts(env, createTask, clock);
  if (hasDatabase(env)) return ports;
  return {
    ...ports,
    webhookEndpoints: { findById: async () => null, listByProjectId: async () => [] },
    webhookEvents: demo.demoWebhookEventRepository,
    tasks: {
      create: createTask,
      find: (taskId) => demo.demoTaskRepository.findById(taskId),
      createdBy: async () => null,
    },
  };
}

export function createGitHubSyncPorts(
  env: Env,
  notifyProject: (projectId: string, input: GitHubNotificationInput) => Promise<void>,
  updateTask: (taskId: string, patch: GitHubTaskPatch) => Promise<void>,
  createTask: (input: GitHubTaskCreateInput) => Promise<string>,
  clock?: Clock,
): GitHubSyncPorts & { webhookEvents: WebhookEventRepository } {
  const ports = createSqlGitHubSyncPorts(env, notifyProject, updateTask, createTask, clock);
  if (hasDatabase(env)) return ports;
  return {
    ...ports,
    projects: { findIdByRepositoryFullName: async () => null },
    webhookEvents: demo.demoWebhookEventRepository,
    statuses: { list: (projectId) => demo.demoTaskRepository.listStatuses(projectId) },
    tasks: { listByGitHubIssueUrl: async () => [], createFromIssue: createTask, update: updateTask },
    issueLinks: demo.demoGitHubIssueLinks,
    comments: demo.demoGitHubComments,
  };
}

export const createGitHubRepositoryUseCasePorts = (env: Env): GitHubRepositoryUseCasePorts =>
  pick(env, createSqlGitHubRepositoryUseCasePorts, () => ({
    ...createSqlGitHubRepositoryUseCasePorts(env),
    repositories: demo.demoGitHubRepositoryStore,
  }));

/** The organization's GitHub repositories as their list reads them: the sample repository in the demo. */
export const createGitHubRepositoryReadPorts = (env: Env): GitHubRepositoryUseCasePorts =>
  pick(env, createSqlGitHubRepositoryUseCasePorts, () => ({
    ...createGitHubRepositoryUseCasePorts(env),
    repositories: demo.sampleGitHubRepositoryStore,
  }));

/** An organization's own webhook secret: the demo stores none. */
export const createGitHubWebhookSecretPorts = (env: Env) => stored(env, createSqlGitHubRepositoryUseCasePorts);

export const createGitHubWebhookTargetRepository = (env: Env) =>
  pick(env, createSqlGitHubWebhookTargetRepository, () => ({ find: async (_integrationId: string) => null }));

export const createGitHubLinkedProjectRepository = (env: Env) =>
  pick(env, createSqlGitHubLinkedProjectRepository, () => ({ findIdByRepositoryFullName: async () => null }));

// ---- API tokens, system update -----------------------------------------------------------------

/** API tokens (and so Remote MCP): none in the demo. */
export const createApiTokenUseCasePorts = (env: Env) => stored(env, createSqlApiTokenUseCasePorts);

/** Updating the installation: the request is kept in the database for the build to read, so none in the demo. */
export const createSystemUpdatePorts = (env: Env, fetcher?: typeof fetch) =>
  stored(env, (env) => createSqlSystemUpdatePorts(env, fetcher));
