import { ApplicationError } from "../../domain/errors";
import { normalizePriority } from "../../domain/task";
import { taskTextLimits } from "../../domain/task-input";
import { genericWebhookLimits, parseWebhookMapping, stringFrom } from "../../domain/webhook";
import type { GenericWebhookPorts } from "../../ports/generic-webhook";

export type HandleGenericWebhookInput = {
  endpointOrProjectId: string;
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
  /**
   * Whether the legacy URL that names a project instead of an endpoint is still taken (GENERIC_WEBHOOK_PROJECT_URLS).
   * Off unless set: the app only hands out endpoint URLs.
   */
  allowProjectUrls?: boolean;
};

export async function handleGenericWebhookUseCase(input: HandleGenericWebhookInput, ports: GenericWebhookPorts) {
  const endpoint = await authenticatedEndpoint(input, ports);
  const payload = typeof input.payload === "function" ? await input.payload() : input.payload;
  const projectId = endpoint.project_id;

  const mapping = parseWebhookMapping(endpoint.mapping_json || null);
  const source = stringFrom(payload.source) ?? mapping.source;
  const idempotencyKey = input.idempotencyKey?.trim() || null;
  // What is kept with the event is checked before it is kept: a refused request stores nothing.
  if (source.length > taskTextLimits.source) throw new ApplicationError("value_too_long", 400, { field: "source" });
  if (idempotencyKey && idempotencyKey.length > genericWebhookLimits.idempotencyKey) {
    throw new ApplicationError("value_too_long", 400, { field: "idempotencyKey" });
  }
  const received = await ports.webhookEvents.receive({
    eventId: ports.ids.create(),
    projectId,
    source,
    endpointId: endpoint.id,
    idempotencyKey,
    payload,
  });
  const eventId = received.eventId;
  if (received.repeat) {
    // Sent again (a timeout on the sender's side): the task made the first time, not a second one.
    if (received.taskId) return { accepted: true, task: await madeEarlier(received.taskId, ports), duplicate: true };
    // An attempt that failed (or stopped) after its task was written: that task, found by the event's operation.
    const made = await ports.tasks.createdBy(eventId, projectId);
    if (made) {
      await ports.webhookEvents.markProcessed(eventId, made);
      return { accepted: true, task: await madeEarlier(made, ports), duplicate: true };
    }
    // Still being made by the first request; one that failed is made now.
    if (received.status !== "failed") throw new ApplicationError("webhook_event_in_progress", 409);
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
async function madeEarlier(taskId: string, ports: GenericWebhookPorts) {
  const task = await ports.tasks.find(taskId);
  return task ? { id: task.id, task_key: task.task_key, created_at: task.created_at } : { id: taskId };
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
) {
  let task: Awaited<ReturnType<GenericWebhookPorts["tasks"]["create"]>>;
  try {
    task = await ports.tasks.create({ ...input, eventId });
  } catch (error) {
    const made = await ports.tasks.createdBy(eventId, input.projectId).catch(() => null);
    if (made) {
      await ports.webhookEvents.markProcessed(eventId, made);
      return (await ports.tasks.find(made)) ?? { id: made };
    }
    await ports.webhookEvents.markFailed(eventId, error instanceof Error ? error.message : String(error));
    throw error;
  }
  // Outside the try: if this write fails, the event stays queued and a repeat finds the task by its operation.
  await ports.webhookEvents.markProcessed(eventId, task.id);
  return task;
}

/**
 * The endpoint the request may post to. The URL names an endpoint, or (legacy URLs, only when allowed) a project: then
 * the token must be the secret of one of that project's enabled endpoints. A request is never accepted without a
 * valid token.
 */
async function authenticatedEndpoint(input: HandleGenericWebhookInput, ports: GenericWebhookPorts) {
  const endpoint = await ports.webhookEndpoints.findById(input.endpointOrProjectId);
  if (endpoint) {
    if (!endpoint.enabled) throw new ApplicationError("webhook_endpoint_disabled", 403);
    if (!input.token || !(await ports.tokens.verify(input.token, endpoint.secret_hash))) {
      throw new ApplicationError("invalid_webhook_token", 401);
    }
    return endpoint;
  }

  // Legacy project URL: the same answer whether or not the project exists, or the URL is off, so it reveals nothing.
  if (!input.allowProjectUrls || !input.token) throw new ApplicationError("invalid_webhook_token", 401);
  const candidates = await ports.webhookEndpoints.listByProjectId(input.endpointOrProjectId);
  for (const candidate of candidates) {
    if (candidate.enabled && (await ports.tokens.verify(input.token, candidate.secret_hash))) return candidate;
  }
  throw new ApplicationError("invalid_webhook_token", 401);
}
