/**
 * The composition root: every use case's ports, from the SQL repositories (D1, PostgreSQL through Hyperdrive, or
 * env.SQL). Presentation builds its use cases' ports only from here.
 *
 * A Worker without a database answers every request that needs one with 503 `database_required`
 * (`requireDatabase`); its health still answers.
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
import type { BulkTaskUpdatePorts, TaskFlowPorts } from "@projectflare/core/ports/task-flow";
import type { Task } from "@projectflare/core/domain/task";
import type { TaskCollaborationRepository } from "@projectflare/core/ports/task-collaboration";
import type { TaskHistoryRepository } from "@projectflare/core/ports/task-history";
import type { WebhookEventRepository } from "@projectflare/core/ports/webhook-events";
import type { Env } from "./cloudflare/env";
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

export { createBackupRepository, createRestorePorts } from "./database/repositories/backup-repository";
export { createDiagnosticsRepository } from "./database/repositories/diagnostics-repository";

/** A feature kept in the database: null without one, where its route answers 503 `database_required`. */
function stored<T>(env: Env, sql: (env: Env) => T): T | null {
  return hasDatabase(env) ? sql(env) : null;
}

/** 503 `database_required` on a Worker without its database (a lost binding, `wrangler dev` without D1). */
export function requireDatabase(env: Env) {
  if (!hasDatabase(env)) throw new ApplicationError("database_required", 503);
}

// ---- Instance, limits, audit -------------------------------------------------------------------

export const createInstanceSettingsRepository = createSqlInstanceSettingsRepository;

/** What a read-only check reads (manage-instance.ts runInstanceCommand, instanceWritableUseCase). */
export const instanceStatePorts = (env: Env) => ({ settings: createInstanceSettingsRepository(env) });

export const createUsageRepository = createSqlUsageRepository;

export const createD1AuditLog = (env: Env, clock?: Clock) => createSqlAuditLog(env, clock);

/** The audit log's pages and the organizations an audited route touches. */
export const createAuditLogReaderRepository = (env: Env) => stored(env, createSqlAuditLogReaderRepository);
export const createAuditScopesRepository = (env: Env) => stored(env, createSqlAuditScopesRepository);

// ---- Sign-in, members, access ------------------------------------------------------------------

/** The Access application an earlier version learned from the first sign-in: none without a database. */
export const findLearnedAccessConfig = (env: Env) =>
  hasDatabase(env) ? findSqlLearnedAccessConfig(env) : Promise.resolve(null);

/** A sign-in by email (Cloudflare Access or the development user). */
export function createEmailSignInPorts(env: Env): EmailSignInPorts {
  return {
    settings: createSqlInstanceSettingsRepository(env),
    restores: { inProgress: () => restoreInProgress(env) },
    users: createSqlEmailUserRepository(env),
    userIds: { create: newUserId },
    members: createSqlMemberUseCasePorts(env),
    audit: createSqlAuditLog(env),
  };
}

export const createMemberRepository = createSqlMemberRepository;
export const createMemberUseCasePorts = createSqlMemberUseCasePorts;

/** What the access policy reads about the caller. */
export const createAccessFacts = (env: Env): AccessFacts => createSqlMemberRepository(env);

/** Changing one's own profile. */
export const createUserUseCasePorts = (env: Env) => stored(env, createSqlUserUseCasePorts);

// ---- Projects and tasks ------------------------------------------------------------------------

export const createProjectUseCasePorts = createSqlProjectUseCasePorts;
export const createProjectReadPorts = createSqlProjectUseCasePorts;
export const createProjectScopeRepository = createSqlProjectScopeRepository;

export const createTaskUseCasePorts = createSqlTaskUseCasePorts;
export const createTaskReadPorts = createSqlTaskUseCasePorts;

/**
 * How several tasks are changed at once (`BulkTaskUpdatePorts`): read and written together, through the task flow
 * `store` gives.
 */
export function createBulkTaskUpdatePorts<T>(
  env: Env,
  store: () => { flow: TaskFlowPorts; present(task: Task): T },
): BulkTaskUpdatePorts<T> {
  return { ...store(), tasks: createSqlTaskRepository(env) };
}

export const createTaskReferencePorts = createSqlTaskReferencePorts;
export const createTaskImportPorts = createSqlTaskImportPorts;

export const createTaskCollaborationUseCasePorts = createSqlTaskCollaborationUseCasePorts;
export const createTaskCollaborationReadPorts = createSqlTaskCollaborationUseCasePorts;

/** A task's comments and recorded changes. */
type TaskTimelinePorts = {
  comments: Pick<TaskCollaborationRepository, "listComments">;
  history: TaskHistoryRepository | null;
};
export const createTaskTimelinePorts = (env: Env): TaskTimelinePorts => ({
  comments: createSqlTaskCollaborationRepository(env),
  history: createSqlTaskHistoryRepository(env),
});

/** Task history, flow metrics and automation rules. */
export const createTaskHistoryRepository = (env: Env) => stored(env, createSqlTaskHistoryRepository);
export const createAutomationRuleRepository = (env: Env) => stored(env, createSqlAutomationRuleRepository);

export const createMilestoneUseCasePorts = createSqlMilestoneUseCasePorts;
export const createTaskCategoryUseCasePorts = createSqlTaskCategoryUseCasePorts;
export const createTaskTemplateUseCasePorts = createSqlTaskTemplateUseCasePorts;
export const createSavedViewUseCasePorts = createSqlSavedViewUseCasePorts;
export const createRecurrenceUseCasePorts = createSqlRecurrenceUseCasePorts;
export const createD1ProjectExportRepository = createSqlProjectExportRepository;
export const createAttachmentUseCasePorts = createSqlAttachmentUseCasePorts;

// ---- Wiki --------------------------------------------------------------------------------------

export const createWikiUseCasePorts = createSqlWikiUseCasePorts;
export const createWikiReadPorts = createSqlWikiUseCasePorts;

// ---- Notifications, inbox, follow-up work ------------------------------------------------------

export const createNotificationUseCasePorts = createSqlNotificationUseCasePorts;
export const createInboxUseCasePorts = createSqlInboxUseCasePorts;
export const createInboxFollowUpPorts = createSqlInboxFollowUpPorts;
export const createOutboxRepository = createSqlOutboxRepository;
export const createD1AutomationRepository = createSqlAutomationRepository;
export const createQueueFailureRepository = createSqlQueueFailureRepository;

/** Sending a notification to a project (its feed and channels). */
export const createProjectNotificationPorts = (env: Env) => stored(env, createSqlNotificationUseCasePorts);

/** Where a new comment is announced (inboxes, the project's channels). */
export const createCommentNotifyPorts = (env: Env) =>
  stored(env, (env) => ({ inbox: createSqlInboxUseCasePorts(env), project: createSqlNotificationUseCasePorts(env) }));

export const createAnnouncementPorts = (env: Env) => stored(env, createSqlAnnouncementPorts);
export const createOnboardingPorts = (env: Env) => stored(env, createSqlOnboardingPorts);

// ---- Plugins -----------------------------------------------------------------------------------

/** The plugin use cases' ports: the built-in catalog, the installed plugins and their runtime. */
export function createPluginPorts(env: Env) {
  return {
    catalog: createPluginCatalog(),
    plugins: createSqlPluginRepository(env),
    runtime: createBuiltInPluginRuntime(env),
  };
}

// ---- Webhooks and GitHub -----------------------------------------------------------------------

export const createWebhookEventRepository = (env: Env): WebhookEventRepository => createSqlWebhookEventRepository(env);
export const createWebhookEndpointUseCasePorts = createSqlWebhookEndpointUseCasePorts;
export const createWebhookEndpointReadPorts = createSqlWebhookEndpointUseCasePorts;

export function createGenericWebhookPorts(
  env: Env,
  createTask: (input: GenericWebhookTaskInput) => Promise<Task>,
  clock?: Clock,
): GenericWebhookPorts {
  return createSqlGenericWebhookPorts(env, createTask, clock);
}

export function createGitHubSyncPorts(
  env: Env,
  notifyProject: (projectId: string, input: GitHubNotificationInput) => Promise<void>,
  updateTask: (taskId: string, patch: GitHubTaskPatch) => Promise<void>,
  createTask: (input: GitHubTaskCreateInput) => Promise<string>,
  clock?: Clock,
): GitHubSyncPorts & { webhookEvents: WebhookEventRepository } {
  return createSqlGitHubSyncPorts(env, notifyProject, updateTask, createTask, clock);
}

export const createGitHubRepositoryUseCasePorts = (env: Env): GitHubRepositoryUseCasePorts =>
  createSqlGitHubRepositoryUseCasePorts(env);
export const createGitHubRepositoryReadPorts = (env: Env): GitHubRepositoryUseCasePorts =>
  createSqlGitHubRepositoryUseCasePorts(env);

/** An organization's own webhook secret. */
export const createGitHubWebhookSecretPorts = (env: Env) => stored(env, createSqlGitHubRepositoryUseCasePorts);

export const createGitHubWebhookTargetRepository = createSqlGitHubWebhookTargetRepository;
export const createGitHubLinkedProjectRepository = createSqlGitHubLinkedProjectRepository;

// ---- API tokens, system update -----------------------------------------------------------------

/** API tokens (and so Remote MCP). */
export const createApiTokenUseCasePorts = (env: Env) => stored(env, createSqlApiTokenUseCasePorts);

/** Updating the installation: the request is kept in the database for the build to read. */
export const createSystemUpdatePorts = (env: Env, fetcher?: typeof fetch) =>
  stored(env, (env) => createSqlSystemUpdatePorts(env, fetcher));
