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
import { createPluginCatalog } from "../../infrastructure/cloudflare/plugins/builtin";
import { postToUserUrl } from "../../infrastructure/cloudflare/outbound";
import type { Env } from "../../infrastructure/cloudflare/env";
import { presentTask } from "../task-presenter";
import {
  createCommentNotifyPorts,
  createD1AutomationRepository,
  createInboxFollowUpPorts,
  createMemberRepository,
  createNotificationUseCasePorts,
  createOutboxRepository,
  createPluginRepository,
  createPluginRuntime,
  createProjectScopeRepository,
  createTaskCollaborationUseCasePorts,
  createTaskReferencePorts,
  createTaskUseCasePorts,
} from "../../infrastructure/adapters";
import { readTaskChangedPayload } from "../../infrastructure/task-event-json";

export function taskFlowPorts(env: Env): TaskFlowPorts {
  return {
    ...createTaskUseCasePorts(env),
    members: createMemberRepository(env),
    references: createTaskReferencePorts(env),
    followUps: {
      request: (events) => dispatchOutbox(env, createOutboxRepository(env).idOf(events)),
      requestAll: (changes) => dispatchOutboxes(env, changes.map(createOutboxRepository(env).idOf)),
    },
  };
}

export function commentFlowPorts(env: Env): CommentFlowPorts {
  return {
    ...createTaskCollaborationUseCasePorts(env),
    notify: createCommentNotifyPorts(env),
    log: { error: (error) => console.error(error) },
  };
}

export function automationPorts(env: Env): AutomationPorts {
  return {
    automations: createD1AutomationRepository(env),
    flow: taskFlowPorts(env),
    notifications: createNotificationUseCasePorts(env),
    // The task as HTTP shows it: the body receivers have always read.
    webhooks: { post: (url, body, headers) => postToUserUrl(url, { ...body, task: presentTask(body.task) }, headers) },
  };
}

function followUpPorts(env: Env): TaskFollowUpPorts {
  return {
    automation: automationPorts(env),
    notifications: createNotificationUseCasePorts(env),
    inbox: createInboxFollowUpPorts(env),
    plugins: {
      catalog: createPluginCatalog(),
      plugins: createPluginRepository(env),
      runtime: createPluginRuntime(env),
      workspaceOfProject: createProjectScopeRepository(env).workspaceOfProject,
    },
  };
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Sends the work of a saved change on (to the queue, or done here without one). Never throws: the change is saved,
 * and a row that could not be sent or done is tried again by the cron.
 */
export async function dispatchOutbox(env: Env, id: string | null): Promise<void> {
  // No id: nothing was recorded (no events, or the demo, which records nothing).
  if (!id) return;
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
 * Sends the work of several saved changes on together (one queue batch per 100 rows, the rows marked sent with one
 * write). Without a queue each is done here, one after another, as `dispatchOutbox` does. Never throws.
 */
export async function dispatchOutboxes(env: Env, ids: (string | null)[]): Promise<void> {
  const due = ids.filter((id): id is string => Boolean(id));
  const queue = env.PROJECTFLARE_QUEUE;
  if (!queue) {
    for (const id of due) await dispatchOutbox(env, id);
    return;
  }
  const outbox = createOutboxRepository(env);
  // A queue takes at most 100 messages a batch.
  for (let start = 0; start < due.length; start += 100) {
    const chunk = due.slice(start, start + 100);
    try {
      await queue.sendBatch(
        chunk.map((id) => ({ body: { type: "outbox.dispatch", id } satisfies OutboxQueueMessage })),
      );
      await outbox.markAllDispatched(chunk);
    } catch (error) {
      console.error(`outbox ${chunk.join(", ")} not sent`, error);
      for (const id of chunk) {
        await outbox.markAttemptFailed(id, errorText(error)).catch((failure: unknown) => console.error(failure));
      }
    }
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
      await runTaskFollowUpsUseCase({ id, ...readTaskChangedPayload(row.payload_json) }, followUpPorts(env));
    }
    await outbox.finish(id);
  } catch (error) {
    await outbox.release(id, errorText(error));
    throw error;
  }
}

/** Sends again the rows not sent (or not done, without a queue) when due, and deletes those done a week ago. */
export async function redeliverOutbox(env: Env, now = new Date(), limit = 100) {
  const outbox = createOutboxRepository(env);
  for (const id of await outbox.listDue(now, limit)) await dispatchOutbox(env, id);
  await outbox.deleteProcessedBefore(new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000));
}
