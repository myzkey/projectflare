import { notifyTaskAssignedUseCase } from "@projectflare/core/application/usecases/manage-inbox";
import { notifyProjectUseCase } from "@projectflare/core/application/usecases/manage-notifications";
import { dispatchPluginHookUseCase } from "@projectflare/core/application/usecases/manage-plugins";
import type { OutboxQueueMessage } from "@projectflare/core/ports/queue";
import { createPluginCatalog, createPluginRuntime } from "../../infrastructure/cloudflare/plugins/builtin";
import type { Env } from "../../infrastructure/cloudflare/env";
import { database, hasDatabase } from "../../infrastructure/database/database";
import { createD1AutomationRepository } from "../../infrastructure/database/repositories/automation-repository";
import { createInboxUseCasePorts } from "../../infrastructure/database/repositories/inbox-repository";
import { projectWorkspaceId } from "../../infrastructure/database/repositories/lookups";
import { createNotificationUseCasePorts } from "../../infrastructure/database/repositories/notification-repository";
import {
  createOutboxRepository,
  type TaskChangedPayload,
} from "../../infrastructure/database/repositories/outbox-repository";
import { createPluginRepository } from "../../infrastructure/database/repositories/plugin-repository";
import { createTaskUseCasePorts } from "../../infrastructure/database/repositories/task-repository";
import { evaluateAutomations } from "./automation-runner";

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
    if (row.type === "task.changed") await taskChanged(env, id, JSON.parse(row.payload_json) as TaskChangedPayload);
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

/**
 * The work that follows a task change, in this order: the project notification, the new assignee's inbox, the
 * plugin hook, then automations. Notifications carry ids of the row, so an attempt after a failure does not
 * repeat them; automations are kept once per trigger by their runs.
 */
async function taskChanged(env: Env, outboxId: string, payload: TaskChangedPayload) {
  const { projectId, taskId, events } = payload;
  const task = await createTaskUseCasePorts(env).tasks.findById(taskId);
  if (!task) return;
  const created = events.find((event) => event.field === "created");
  const assigned = events.find((event) => event.field === "assignee_user_id");
  const actorUserId = (created ?? assigned ?? events[0])?.actor_user_id ?? null;

  if (created) {
    await notifyProjectUseCase(
      projectId,
      { title: "Task created", body: `${task.title} was created.`, source: task.source || "app" },
      createNotificationUseCasePorts(env),
      { id: `${outboxId}_project` },
    );
  }
  const assigneeUserId = assigned ? (assigned.new_value as string | null) : created ? task.assignee_user_id : null;
  if (assigneeUserId) await notifyAssignee(env, `${outboxId}_assigned`, taskId, assigneeUserId, actorUserId);
  if (created) {
    const workspaceId = await projectWorkspaceId(env, projectId);
    if (workspaceId) {
      await dispatchPluginHookUseCase(
        { name: "task:created", workspaceId, projectId, taskId, title: task.title, source: task.source },
        { catalog: createPluginCatalog(), plugins: createPluginRepository(env), runtime: createPluginRuntime(env) },
      );
    }
  }
  // Whether any rule is on is decided here, not when the change is written.
  if (await createD1AutomationRepository(env).hasEnabledRules(projectId)) {
    await evaluateAutomations(env, {
      type: "automation.evaluate",
      projectId,
      taskId,
      trigger: { kind: "events", events },
    });
  }
}

/** Tells the new assignee in their inbox (unless they assigned it themselves), once under the given id. */
async function notifyAssignee(
  env: Env,
  id: string,
  taskId: string,
  assigneeUserId: string,
  actorUserId: string | null,
) {
  const ports = createInboxUseCasePorts(env);
  const exists = await database(env)
    .db.selectFrom("inbox_notifications")
    .select("id")
    .where("id", "=", id)
    .executeTakeFirst();
  if (exists) return;
  await notifyTaskAssignedUseCase({ taskId, assigneeUserId, actorUserId }, { ...ports, ids: { create: () => id } });
}
