/**
 * Where the task flows get their ports: the one place that builds them for HTTP, MCP, the queue and the cron,
 * including the outbox's (the record of a saved change's follow-up work). How the outbox is delivered is decided in
 * core (`usecases/deliver-outbox`); this builds its ports and chooses the queue when it is bound, inline otherwise.
 */
import {
  dispatchOutboxesUseCase,
  dispatchOutboxUseCase,
  processOutboxUseCase,
  redeliverOutboxUseCase,
} from "@projectflare/core/application/usecases/deliver-outbox";
import type { OutboxDispatch, OutboxDispatchPorts } from "@projectflare/core/ports/outbox";
import type {
  AutomationPorts,
  CommentFlowPorts,
  TaskFlowPorts,
  TaskFollowUpPorts,
} from "@projectflare/core/ports/task-flow";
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
  createPluginPorts,
  createProjectScopeRepository,
  createTaskCollaborationUseCasePorts,
  createTaskReferencePorts,
  createTaskUseCasePorts,
} from "../../infrastructure/adapters";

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
    plugins: { ...createPluginPorts(env), workspaceOfProject: createProjectScopeRepository(env).workspaceOfProject },
  };
}

/** A queue takes at most 100 messages a batch. */
const queueBatchSize = 100;

/** The queue when it is bound (it retries a message whose work failed); otherwise the work is done here. */
function outboxDispatch(env: Env): OutboxDispatch {
  const queue = env.PROJECTFLARE_QUEUE;
  if (queue) {
    return {
      kind: "queue",
      batchSize: queueBatchSize,
      send: async (message) => void (await queue.send(message)),
      sendBatch: async (messages) => void (await queue.sendBatch(messages.map((body) => ({ body })))),
    };
  }
  return { kind: "inline", process: (id) => processOutbox(env, id) };
}

function outboxDispatchPorts(env: Env): OutboxDispatchPorts {
  return { outbox: createOutboxRepository(env), dispatch: outboxDispatch(env), log: console };
}

/** Sends the work of a saved change on (to the queue, or done here without one). Never throws. */
export function dispatchOutbox(env: Env, id: string | null): Promise<void> {
  return dispatchOutboxUseCase(id, outboxDispatchPorts(env));
}

/** Sends the work of several saved changes on together. Never throws. */
function dispatchOutboxes(env: Env, ids: (string | null)[]): Promise<void> {
  return dispatchOutboxesUseCase(ids, outboxDispatchPorts(env));
}

/** Does a row's work, once (a queue message, or inline). Throws when the work failed, so the queue tries it again. */
export function processOutbox(env: Env, id: string): Promise<void> {
  return processOutboxUseCase(id, { outbox: createOutboxRepository(env), followUps: followUpPorts(env) });
}

/** Cron: sends again the rows not sent (or not done, without a queue) when due, and deletes old done ones. */
export function redeliverOutbox(env: Env, now = new Date(), limit?: number): Promise<void> {
  return redeliverOutboxUseCase({ now, limit }, outboxDispatchPorts(env));
}
