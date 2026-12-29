import { listLimit } from "../../domain/values";
import { type GitHubWebhookPayload, repositoryFullNameFromPayload } from "../../domain/github";
import {
  checkWebhookEventRetry,
  claimWebhookEvent,
  failWebhookEvent,
  genericWebhookEventType,
  genericWebhookLimits,
  gitHubEventListLimit,
  isFinishedWebhookStatus,
  type NewWebhookEvent,
  queueSendFailed,
  receiveWebhookEvent,
  queueSendFailedWebhookEvent,
  requeueWebhookEvent,
  webhookDeliveryAction,
  WebhookEventBusyError,
  webhookEventPurgeCutoffs,
  finishedWebhookStatuses,
} from "../../domain/webhook";
import type { GitHubSyncPorts } from "../../ports/github-sync";
import type { GitHubQueueMessage } from "../../ports/queue";
import type { GitHubDeliveryPorts, WebhookEventRepository } from "../../ports/webhook-events";
import { processGitHubWebhookUseCase } from "./process-github-webhook";

/**
 * Keeps a new event (GitHub or generic) once per sender's id. An endpoint keeps only its newest
 * `genericWebhookLimits.eventsPerEndpoint` events: the oldest go when a new one is kept.
 */
export async function keepWebhookEvent(
  event: NewWebhookEvent,
  webhookEvents: Pick<WebhookEventRepository, "insertOnce" | "trimEndpoint">,
) {
  const received = await webhookEvents.insertOnce(event);
  if (!received.repeat && event.endpointId) {
    await webhookEvents.trimEndpoint(event.endpointId, genericWebhookLimits.eventsPerEndpoint);
  }
  return received;
}

export type GitHubDeliveryInput = {
  /** GitHub's X-GitHub-Delivery: a delivery is kept once per id. */
  deliveryId: string | null;
  eventName: string;
  action: string | null;
  /** Sent to an organization's own webhook URL: only that organization's repositories match. */
  workspaceId: string | null;
  repositoryFullName: string | null;
  /** The body as GitHub signed it: kept with the event, and read back by the consumer. */
  rawBody: string;
  payload: GitHubWebhookPayload;
};

/**
 * A GitHub delivery whose signature was checked: kept once per delivery id, then queued (or, without a queue,
 * processed at once). GitHub's "Redeliver" of a finished one does nothing; of one that failed or is still queued, it
 * is queued and sent again (a manual way to recover).
 */
export async function receiveGitHubDeliveryUseCase(input: GitHubDeliveryInput, ports: GitHubDeliveryPorts) {
  const projectId = input.repositoryFullName
    ? await ports.projects.findIdByRepositoryFullName(input.repositoryFullName, input.workspaceId)
    : null;
  const received = await keepWebhookEvent(
    receiveWebhookEvent(
      {
        id: ports.ids.create(),
        source: "github",
        scope: input.workspaceId ?? "",
        externalId: input.deliveryId,
        projectId,
        endpointId: null,
        eventType: `${input.eventName}.${input.action ?? "received"}`,
        payload: input.rawBody,
      },
      ports.clock.now(),
    ),
    ports.webhookEvents,
  );
  const eventId = received.event?.id ?? ports.ids.create();
  const action = webhookDeliveryAction(received);
  if (action !== "ignore") {
    if (action === "requeue_and_send") await ports.webhookEvents.transition(eventId, requeueWebhookEvent());
    await sendGitHubEvent(
      {
        type: "github.webhook",
        eventId,
        deliveryId: input.deliveryId,
        eventName: input.eventName,
        action: input.action,
        repositoryFullName: input.repositoryFullName,
        ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
        // Without storage there is nowhere to read it back from.
        ...(received.event ? {} : { payload: input.payload }),
      },
      ports,
    );
  }
  return { eventId, duplicate: received.repeat, queued: ports.queue !== null, projectId };
}

/**
 * To the queue, or processed at once without one (another request processing the same event finishes it). The
 * message carries the event's id, not its payload (a queue message holds at most 128 KB). An event that could not be
 * queued stays kept, failed with `queueSendFailed`, for the cron to send again; the delivery is answered as received.
 */
async function sendGitHubEvent(message: GitHubQueueMessage, ports: GitHubDeliveryPorts) {
  if (!ports.queue) {
    try {
      await ports.processNow(message);
    } catch (error) {
      if (!(error instanceof WebhookEventBusyError)) throw error;
    }
    return;
  }
  try {
    await ports.queue.send(message);
  } catch (error) {
    if (message.payload) throw error;
    await ports.webhookEvents.transition(message.eventId, queueSendFailedWebhookEvent(ports.clock.now()));
  }
}

/**
 * Processes a queued GitHub event, once: a redelivered message of a finished event does nothing. One consumer at a
 * time: a redelivery of an event still queued sends a second message, and two consumers must not handle it together.
 * The one that does not get it throws `WebhookEventBusyError` (retried, then finds it finished or free again). A
 * failure is kept with the event (to be found and retried) and thrown again for the queue's own retries.
 */
export async function processGitHubEventUseCase(
  message: GitHubQueueMessage,
  ports: GitHubSyncPorts & { webhookEvents: WebhookEventRepository },
): Promise<void> {
  const events = ports.webhookEvents;
  const event = await events.find(message.eventId);
  if (event && isFinishedWebhookStatus(event.status)) return;
  // Messages sent before payloads stayed with the event carry theirs.
  const payload = message.payload ?? (event ? (JSON.parse(event.payloadJson) as GitHubWebhookPayload) : null);
  if (!payload) return;
  if (event && !(await events.transition(message.eventId, claimWebhookEvent(ports.clock.now())))) {
    const now = await events.find(message.eventId);
    if (!now || isFinishedWebhookStatus(now.status)) return;
    throw new WebhookEventBusyError(message.eventId);
  }
  try {
    await processGitHubWebhookUseCase(
      {
        eventId: message.eventId,
        eventName: message.eventName,
        repositoryFullName: message.repositoryFullName,
        projectId: message.projectId ?? null,
        workspaceId: message.workspaceId ?? null,
        payload,
      },
      ports,
    );
  } catch (error) {
    await events.transition(message.eventId, failWebhookEvent(error, ports.clock.now()));
    throw error;
  }
}

/**
 * Sends a failed GitHub event of the project again, from its kept payload. The caller may act on this project only:
 * if the repository has since been linked to another project, the event is skipped there, not processed. Answers with
 * how the event stands after (processed at once without a queue).
 */
export async function retryWebhookEventUseCase(
  input: { projectId: string; eventId: string },
  ports: GitHubDeliveryPorts,
) {
  const events = ports.webhookEvents;
  const event = await events.find(input.eventId);
  checkWebhookEventRetry(event, input.projectId);
  const payload = JSON.parse(event!.payloadJson) as GitHubWebhookPayload;
  const [eventName = "unknown"] = event!.eventType.split(".");
  await events.transition(input.eventId, requeueWebhookEvent());
  await sendGitHubEvent(
    {
      type: "github.webhook",
      eventId: input.eventId,
      deliveryId: null,
      eventName,
      action: payload.action || null,
      repositoryFullName: payload.repository?.full_name || repositoryFullNameFromPayload(payload),
      projectId: input.projectId,
      // Sent to an organization's own URL: still only that organization's repositories.
      ...(event!.scope ? { workspaceId: event!.scope } : {}),
    },
    ports,
  ).catch((error: unknown) => ports.reportError(error));
  const after = await events.find(input.eventId);
  return { queued: ports.queue !== null, status: after?.status ?? "queued", error: after?.error ?? null };
}

/** GitHub events that could not be queued when they came: sent again (the cron), when there is a queue. */
export async function resendUnsentGitHubEventsUseCase(ports: GitHubDeliveryPorts, limit = 100) {
  if (!ports.queue) return;
  const unsent = await ports.webhookEvents.listOldest(
    { source: "github", status: "failed", error: queueSendFailed },
    limit,
  );
  for (const event of unsent) {
    if (event.projectId) await retryWebhookEventUseCase({ projectId: event.projectId, eventId: event.id }, ports);
  }
}

/** A project's events, newest first, optionally of one status (failed ones, to retry). */
export async function listWebhookEventsUseCase(
  input: { projectId: string; status: string | null; limit: unknown },
  ports: { webhookEvents: Pick<WebhookEventRepository, "listByProject"> },
) {
  return ports.webhookEvents.listByProject(input.projectId, input.status || null, listLimit(input.limit));
}

/**
 * Events past their keeping (`webhookEventRetentionDays`, the hourly cron): finished ones (their sender's id may then
 * be used again), failed or still queued ones sooner, and generic webhook events whose endpoint is gone.
 */
export async function purgeWebhookEventsUseCase(
  now: string,
  ports: { webhookEvents: Pick<WebhookEventRepository, "deleteReceivedBefore" | "deleteWithoutEndpoint"> },
) {
  const { finishedBefore, unfinishedBefore } = webhookEventPurgeCutoffs(new Date(now));
  await ports.webhookEvents.deleteReceivedBefore(finishedBefore.toISOString(), { in: finishedWebhookStatuses });
  await ports.webhookEvents.deleteReceivedBefore(unfinishedBefore.toISOString(), { notIn: finishedWebhookStatuses });
  await ports.webhookEvents.deleteWithoutEndpoint(genericWebhookEventType);
}

/** A project's latest GitHub events (`gitHubEventListLimit`), newest first, without their payload. */
export async function listGitHubEventsUseCase(
  projectId: string,
  ports: { webhookEvents: Pick<WebhookEventRepository, "listBySource"> },
) {
  return ports.webhookEvents.listBySource(projectId, "github", gitHubEventListLimit);
}
