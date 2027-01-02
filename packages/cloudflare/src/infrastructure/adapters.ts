/**
 * The composition root: every use case's ports, from the SQL repositories (D1, PostgreSQL through Hyperdrive, or
 * env.SQL). Presentation builds its use cases' ports only from here.
 *
 * A Worker without a database answers every request that needs one with 503 `database_required`
 * (`requireDatabase`); its health still answers.
 */
import type { AccessFacts } from "@projectflare/core/application/usecases/access-policy";
import { ApplicationError } from "@projectflare/core/domain/errors";
import type { EmailSignInPorts } from "@projectflare/core/ports/sign-in";
import type { BulkTaskUpdatePorts, TaskFlowPorts } from "@projectflare/core/ports/task-flow";
import type { Task } from "@projectflare/core/domain/task";
import type { TaskCollaborationRepository } from "@projectflare/core/ports/task-collaboration";
import type { TaskHistoryRepository } from "@projectflare/core/ports/task-history";
import type { Env } from "./cloudflare/env";
import { systemClock } from "./clock";
import { newUserId } from "./cloudflare/ids";
import { createPluginCatalog, createPluginRuntime } from "./cloudflare/plugins/builtin";
import { hasDatabase } from "./database/database";
import { findLearnedAccessConfig as findSqlLearnedAccessConfig } from "./database/repositories/access-settings-repository";
import { createAuditLog } from "./database/repositories/audit-log-repository";
import { restoreInProgress } from "./database/repositories/backup-repository";
import { createInboxUseCasePorts } from "./database/repositories/inbox-repository";
import { createInstanceSettingsRepository } from "./database/repositories/instance-settings-repository";
import { createMemberRepository, createMemberUseCasePorts } from "./database/repositories/member-repository";
import { createNotificationUseCasePorts } from "./database/repositories/notification-repository";
import { createPluginRepository } from "./database/repositories/plugin-repository";
import { createTaskCollaborationRepository } from "./database/repositories/task-collaboration-repository";
import { createTaskHistoryRepository } from "./database/repositories/task-history-repository";
import { createTaskRepository } from "./database/repositories/task-repository";
import { createEmailUserRepository } from "./database/repositories/user-repository";

export { createBackupRepository, createRestorePorts } from "./database/repositories/backup-repository";
export { createDiagnosticsRepository } from "./database/repositories/diagnostics-repository";

/** 503 `database_required` on a Worker without its database (a lost binding, `wrangler dev` without D1). */
export function requireDatabase(env: Env) {
  if (!hasDatabase(env)) throw new ApplicationError("database_required", 503);
}

// ---- Instance, limits, audit -------------------------------------------------------------------

export { createInstanceSettingsRepository } from "./database/repositories/instance-settings-repository";

/** What a read-only check reads (manage-instance.ts runInstanceCommand, instanceWritableUseCase). */
export const instanceStatePorts = (env: Env) => ({ settings: createInstanceSettingsRepository(env) });

export { createUsageRepository } from "./database/repositories/instance-settings-repository";

export { createAuditLog } from "./database/repositories/audit-log-repository";

/** The audit log's pages and the organizations an audited route touches. */
export {
  createAuditLogReaderRepository,
  createAuditScopesRepository,
} from "./database/repositories/audit-log-repository";

// ---- Sign-in, members, access ------------------------------------------------------------------

/** The Access application an earlier version learned from the first sign-in: none without a database. */
export const findLearnedAccessConfig = (env: Env) =>
  hasDatabase(env) ? findSqlLearnedAccessConfig(env) : Promise.resolve(null);

/** A sign-in by email (Cloudflare Access or the development user). */
export function createEmailSignInPorts(env: Env): EmailSignInPorts {
  return {
    settings: createInstanceSettingsRepository(env),
    restores: { inProgress: () => restoreInProgress(env) },
    users: createEmailUserRepository(env),
    userIds: { create: newUserId },
    members: createMemberUseCasePorts(env),
    audit: createAuditLog(env),
  };
}

export { createMemberRepository, createMemberUseCasePorts } from "./database/repositories/member-repository";

/** What the access policy reads about the caller. */
export const createAccessFacts = (env: Env): AccessFacts => createMemberRepository(env);

/** Changing one's own profile. */
export { createUserUseCasePorts } from "./database/repositories/user-repository";

// ---- Projects and tasks ------------------------------------------------------------------------

export { createProjectUseCasePorts, createProjectScopeRepository } from "./database/repositories/project-repository";

export { createTaskUseCasePorts } from "./database/repositories/task-repository";

/**
 * How several tasks are changed at once (`BulkTaskUpdatePorts`): read and written together, through the task flow
 * `store` gives.
 */
export function createBulkTaskUpdatePorts<T>(
  env: Env,
  store: () => { flow: TaskFlowPorts; present(task: Task): T },
): BulkTaskUpdatePorts<T> {
  return { ...store(), tasks: createTaskRepository(env) };
}

export { createTaskReferencePorts } from "./database/repositories/task-metadata";
export { createTaskImportPorts } from "./database/repositories/task-import-repository";

export { createTaskCollaborationUseCasePorts } from "./database/repositories/task-collaboration-repository";

/** A task's comments and recorded changes. */
type TaskTimelinePorts = {
  comments: Pick<TaskCollaborationRepository, "listComments">;
  history: TaskHistoryRepository;
};
export const createTaskTimelinePorts = (env: Env): TaskTimelinePorts => ({
  comments: createTaskCollaborationRepository(env),
  history: createTaskHistoryRepository(env),
});

/** Task history, flow metrics and automation rules. */
export {
  createTaskHistoryRepository,
  createAutomationRuleRepository,
} from "./database/repositories/task-history-repository";

export { createMilestoneUseCasePorts } from "./database/repositories/milestone-repository";
export { createTaskCategoryUseCasePorts } from "./database/repositories/task-category-repository";
export { createTaskTemplateUseCasePorts } from "./database/repositories/task-template-ports";
export { createSavedViewUseCasePorts } from "./database/repositories/saved-view-repository";
export { createRecurrenceUseCasePorts } from "./database/repositories/recurrence-repository";
export { createProjectExportRepository } from "./database/repositories/project-export-repository";
export { createAttachmentUseCasePorts } from "./database/repositories/attachment-repository";
export { createCustomEmojiUseCasePorts } from "./database/repositories/custom-emoji-repository";
export {
  createAiActivitySettingsPorts,
  createAiActivityPublishPorts,
  createAiActivityLinkPorts,
} from "./database/repositories/ai-activity-repository";

// ---- Wiki --------------------------------------------------------------------------------------

export { createWikiUseCasePorts } from "./database/repositories/wiki-repository";

// ---- Notifications, inbox, follow-up work ------------------------------------------------------

export { createNotificationUseCasePorts } from "./database/repositories/notification-repository";
export { createInboxUseCasePorts, createInboxFollowUpPorts } from "./database/repositories/inbox-repository";
export { createOutboxRepository } from "./database/repositories/outbox-repository";
export { createAutomationRepository } from "./database/repositories/automation-repository";
export { createQueueFailureRepository } from "./database/repositories/queue-failure-repository";

/** Where a new comment is announced (inboxes, the project's channels). */
export const createCommentNotifyPorts = (env: Env) => ({
  inbox: createInboxUseCasePorts(env),
  project: createNotificationUseCasePorts(env),
});

export { createAnnouncementPorts } from "./database/repositories/announcement-repository";
export { createOnboardingPorts } from "./database/repositories/onboarding-repository";

// ---- Plugins -----------------------------------------------------------------------------------

/** The plugin use cases' ports: the built-in catalog, the installed plugins and their runtime. */
export function createPluginPorts(env: Env) {
  return {
    catalog: createPluginCatalog(),
    plugins: createPluginRepository(env),
    runtime: createPluginRuntime(env),
    clock: systemClock,
  };
}

// ---- Webhooks and GitHub -----------------------------------------------------------------------

export { createWebhookEventRepository } from "./database/repositories/webhook-event-repository";
export { createWebhookEndpointUseCasePorts } from "./database/repositories/webhook-endpoint-repository";

export { createGenericWebhookPorts } from "./database/repositories/generic-webhook-adapter";
export { createGitHubSyncPorts } from "./database/repositories/github-sync-adapter";
export {
  createGitHubRepositoryUseCasePorts,
  createGitHubWebhookTargetRepository,
  createGitHubLinkedProjectRepository,
} from "./database/repositories/github-repository";

// ---- API tokens, system update -----------------------------------------------------------------

/** API tokens (and so Remote MCP). */
export { createApiTokenUseCasePorts } from "./database/repositories/api-token-repository";

/** Updating the installation: the request is kept in the database for the build to read. */
export { createSystemUpdatePorts } from "./cloudflare/system-update/system-update-ports";
