import { ApplicationError } from "../../domain/errors";
import { normalizePriority, type Task } from "../../domain/task";
import { taskTextLimits } from "../../domain/task-input";
import {
  failWebhookEvent,
  finishWebhookEvent,
  genericWebhookEventType,
  genericWebhookLimits,
  parseWebhookMapping,
  receiveWebhookEvent,
  storedGenericWebhookPayload,
  stringFrom,
} from "../../domain/webhook";
import type { GenericWebhookPorts } from "../../ports/generic-webhook";
import { keepWebhookEvent } from "./webhook-events";

export type HandleGenericWebhookInput = {
  endpointId: string;
  token: string | null;
  /**
   * The JSON body, or how to read it. A function is called only once the token is checked, so the body of a sender
   * without a valid token is never parsed.
   */
  payload: Record<string, unknown> | (() => Promise<Record<string, unknown>>);
  /**
   * The sender's Idempotency-Key: a repeat with it gets which task the first request made (id, key, created_at),
   * not a second task.
   */
  idempotencyKey?: string | null;
};

/** Which task an earlier request made (a repeat's answer): its id, and its key and when it was made if it is found. */
export type TaskReceipt = { id: string; taskKey?: string | null; createdAt?: string };

export async function handleGenericWebhookUseCase(
  input: HandleGenericWebhookInput,
  ports: GenericWebhookPorts,
): Promise<{ accepted: true; task: Task | TaskReceipt; duplicate: boolean }> {
  const endpoint = await authenticatedEndpoint(input, ports);
  const payload = typeof input.payload === "function" ? await input.payload() : input.payload;
  const projectId = endpoint.projectId;

  const mapping = parseWebhookMapping(endpoint.mappingJson || null);
  const source = stringFrom(payload.source) ?? mapping.source;
  const idempotencyKey = input.idempotencyKey?.trim() || null;
  // What is kept with the event is checked before it is kept: a refused request stores nothing.
  if (source.length > taskTextLimits.source) throw new ApplicationError("value_too_long", 400, { field: "source" });
  if (idempotencyKey && idempotencyKey.length > genericWebhookLimits.idempotencyKey) {
    throw new ApplicationError("value_too_long", 400, { field: "idempotencyKey" });
  }
  const newEventId = ports.ids.create();
  const received = await keepWebhookEvent(
    receiveWebhookEvent(
      {
        id: newEventId,
        source,
        // Keys are the sender's own: unique within the endpoint.
        scope: endpoint.id,
        externalId: idempotencyKey,
        projectId,
        endpointId: endpoint.id,
        eventType: genericWebhookEventType,
        payload: storedGenericWebhookPayload(endpoint.id, payload),
      },
      ports.clock.now(),
    ),
    ports.webhookEvents,
  );
  const eventId = received.event?.id ?? newEventId;
  if (received.repeat) {
    const taskId = received.event?.taskId ?? null;
    // Sent again (a timeout on the sender's side): the task made the first time, not a second one.
    if (taskId) return { accepted: true, task: await madeEarlier(taskId, ports), duplicate: true };
    // An attempt that failed (or stopped) after its task was written: that task, found by the event's operation.
    const made = await ports.tasks.createdBy(eventId, projectId);
    if (made) {
      await processed(eventId, made, ports);
      return { accepted: true, task: await madeEarlier(made, ports), duplicate: true };
    }
    // Still being made by the first request; one that failed is made now.
    if ((received.event?.status ?? "queued") !== "failed") throw new ApplicationError("webhook_event_in_progress", 409);
  }
  // The same path as a task made in the app: history, automations, hooks and one notification.
  const task = await createWebhookTask(eventId, ports, {
    projectId,
    title: stringFrom(payload.title) ?? "Untitled webhook task",
    description: stringFrom(payload.description),
    // As sent (checked as any task's: a wrong one is 400 invalid_priority); else the endpoint's default.
    priority: stringFrom(payload.priority) || normalizePriority(mapping.defaultPriority),
    dueOn: stringFrom(payload.dueDate) ?? stringFrom(payload.due_on),
    source,
    externalUrl: stringFrom(payload.externalUrl) ?? stringFrom(payload.external_url),
  });

  return { accepted: true, task, duplicate: false };
}

/**
 * What a repeat answers: which task the first request made (id, key, when), never the task as it is now. The token
 * only lets its holder make tasks, not read what members wrote in them since.
 */
async function madeEarlier(taskId: string, ports: GenericWebhookPorts): Promise<TaskReceipt> {
  const task = await ports.tasks.find(taskId);
  return task ? { id: task.id, taskKey: task.taskKey ?? null, createdAt: task.createdAt } : { id: taskId };
}

/**
 * Creates the task and records the outcome on the event: the task, or the error (to find and send again). A failure
 * after the task was written (its follow-up work, reading it back) is not a failed event: the task is found by the
 * event's operation and kept as the event's, so sending again never makes a second one.
 */
async function createWebhookTask(
  eventId: string,
  ports: GenericWebhookPorts,
  input: Omit<Parameters<GenericWebhookPorts["tasks"]["create"]>[0], "eventId">,
): Promise<Task | TaskReceipt> {
  let task: Awaited<ReturnType<GenericWebhookPorts["tasks"]["create"]>>;
  try {
    task = await ports.tasks.create({ ...input, eventId });
  } catch (error) {
    const made = await ports.tasks.createdBy(eventId, input.projectId).catch(() => null);
    if (made) {
      await processed(eventId, made, ports);
      return (await ports.tasks.find(made)) ?? { id: made };
    }
    await ports.webhookEvents.transition(eventId, failWebhookEvent(error, now(ports)));
    throw error;
  }
  // Outside the try: if this write fails, the event stays queued and a repeat finds the task by its operation.
  await processed(eventId, task.id, ports);
  return task;
}

const now = (ports: GenericWebhookPorts) => ports.clock.now();

/** Processed, with the task it made. */
async function processed(eventId: string, taskId: string, ports: GenericWebhookPorts) {
  await ports.webhookEvents.transition(eventId, finishWebhookEvent({ status: "processed", taskId }, now(ports)));
}

/**
 * The endpoint the request may post to: the one the URL names, with its token. An unknown endpoint answers as a
 * wrong token does, so the URL reveals nothing. A request is never accepted without a valid token.
 */
async function authenticatedEndpoint(input: HandleGenericWebhookInput, ports: GenericWebhookPorts) {
  const endpoint = await ports.webhookEndpoints.findById(input.endpointId);
  if (!endpoint) throw new ApplicationError("invalid_webhook_token", 401);
  if (!endpoint.enabled) throw new ApplicationError("webhook_endpoint_disabled", 403);
  if (!input.token || !(await ports.tokens.verify(input.token, endpoint.secretHash))) {
    throw new ApplicationError("invalid_webhook_token", 401);
  }
  return endpoint;
}
