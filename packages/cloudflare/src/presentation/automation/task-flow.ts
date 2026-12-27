/**
 * Where the task flows get their ports: the one place that builds them for HTTP, MCP, the queue and the cron, and
 * that delivers the outbox (the record of a saved change's follow-up work).
 */
import { runTaskFollowUpsUseCase } from "@projectflare/core/application/usecases/task-follow-ups";
import type { OutboxQueueMessage } from "@projectflare/core/ports/queue";
import type {
  AutomationPorts,
  CommentFlowPorts,
  TaskFlowPorts,
  TaskFollowUpPorts,
} from "@projectflare/core/ports/task-flow";
import { createPluginCatalog, createPluginRuntime } from "../../infrastructure/cloudflare/plugins/builtin";
import { postToUserUrl } from "../../infrastructure/cloudflare/outbound";
import type { Env } from "../../infrastructure/cloudflare/env";
import { hasDatabase } from "../../infrastructure/database/database";
import { createD1AutomationRepository } from "../../infrastructure/database/repositories/automation-repository";
import {
  createInboxUseCasePorts,
  inboxNotificationExists,
} from "../../infrastructure/database/repositories/inbox-repository";
import { projectWorkspaceId, taskProjectId } from "../../infrastructure/database/repositories/lookups";
import { createD1MemberRepository } from "../../infrastructure/database/repositories/member-repository";
import { createNotificationUseCasePorts } from "../../infrastructure/database/repositories/notification-repository";
import {
  createOutboxRepository,
  taskOutboxId,
  type TaskChangedPayload,
} from "../../infrastructure/database/repositories/outbox-repository";
import { createPluginRepository } from "../../infrastructure/database/repositories/plugin-repository";
import { createTaskCollaborationUseCasePorts } from "../../infrastructure/database/repositories/task-collaboration-repository";
import {
  listTaskReferences,
  resolveTaskCategoryId,
  resolveTaskMilestoneId,
} from "../../infrastructure/database/repositories/task-metadata";
import { createTaskUseCasePorts } from "../../infrastructure/database/repositories/task-repository";

export function taskFlowPorts(env: Env): TaskFlowPorts {
  return {
    ...createTaskUseCasePorts(env),
    // Demo mode (no database) has no members to check against.
    members: hasDatabase(env) ? createD1MemberRepository(env) : null,
    references: {
      projectOfTask: (taskId) => taskProjectId(env, taskId),
      categories: (projectId) => listTaskReferences(env, "task_categories", projectId),
      milestones: (projectId) => listTaskReferences(env, "task_milestones", projectId),
      categoryIdByName: (projectId, name, now) => resolveTaskCategoryId(env, projectId, name, now),
      milestoneIdByName: (projectId, name, dueOn, now) => resolveTaskMilestoneId(env, projectId, name, dueOn, now),
    },
    followUps: { request: (events) => dispatchOutbox(env, taskOutboxId(events)) },
  };
}

export function commentFlowPorts(env: Env): CommentFlowPorts {
  return {
    ...createTaskCollaborationUseCasePorts(env),
    notify: hasDatabase(env)
      ? { inbox: createInboxUseCasePorts(env), project: createNotificationUseCasePorts(env) }
      : null,
    log: { error: (error) => console.error(error) },
  };
}

export function automationPorts(env: Env): AutomationPorts {
  return {
    automations: createD1AutomationRepository(env),
    flow: taskFlowPorts(env),
    notifications: createNotificationUseCasePorts(env),
    webhooks: { post: (url, body, headers) => postToUserUrl(url, body, headers) },
  };
}

function followUpPorts(env: Env): TaskFollowUpPorts {
  return {
    automation: automationPorts(env),
    notifications: createNotificationUseCasePorts(env),
    inbox: { ...createInboxUseCasePorts(env), exists: (id) => inboxNotificationExists(env, id) },
    plugins: {
      catalog: createPluginCatalog(),
      plugins: createPluginRepository(env),
      runtime: createPluginRuntime(env),
      workspaceOfProject: (projectId) => projectWorkspaceId(env, projectId),
    },
  };
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Sends the work of a saved change on (to the queue, or done here without one). Never throws: the change is saved,
 * and a row that could not be sent or done is tried again by the cron.
 */
export async function dispatchOutbox(env: Env, id: string | null): Promise<void> {
  if (!id || !hasDatabase(env)) return;
  const outbox = createOutboxRepository(env);
  try {
    if (env.PROJECTFLARE_QUEUE) {
      const message: OutboxQueueMessage = { type: "outbox.dispatch", id };
      await env.PROJECTFLARE_QUEUE.send(message);
      await outbox.markDispatched(id);
    } else {
      await processOutbox(env, id);
    }
  } catch (error) {
    console.error(`outbox ${id} not sent`, error);
    await outbox.markAttemptFailed(id, errorText(error)).catch((failure: unknown) => console.error(failure));
  }
}

/**
 * Does a row's work, once: a row already done, or held by another worker, is left alone (a message sent twice, as
 * when the cron sends again one whose sending was not recorded). Throws when the work failed, after giving the row
 * back, so the queue tries it again.
 */
export async function processOutbox(env: Env, id: string): Promise<void> {
  const outbox = createOutboxRepository(env);
  const row = await outbox.find(id);
  if (!row || row.processed_at || !(await outbox.claim(id))) return;
  try {
    if (row.type === "task.changed") {
      const payload = JSON.parse(row.payload_json) as TaskChangedPayload;
      await runTaskFollowUpsUseCase({ id, ...payload }, followUpPorts(env));
    }
    await outbox.finish(id);
  } catch (error) {
    await outbox.release(id, errorText(error));
    throw error;
  }
}

/** Sends again the rows not sent (or not done, without a queue) when due, and deletes those done a week ago. */
export async function redeliverOutbox(env: Env, now = new Date(), limit = 100) {
  if (!hasDatabase(env)) return;
  const outbox = createOutboxRepository(env);
  for (const id of await outbox.listDue(now, limit)) await dispatchOutbox(env, id);
  await outbox.deleteProcessedBefore(new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000));
}
