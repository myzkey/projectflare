import { describe, expect, it, vi } from "vitest";
import {
  listWebhookEventsUseCase,
  processGitHubEventUseCase,
  purgeWebhookEventsUseCase,
  receiveGitHubDeliveryUseCase,
  resendUnsentGitHubEventsUseCase,
  retryWebhookEventUseCase,
} from "../packages/core/src/application/usecases/webhook-events";
import { ApplicationError } from "../packages/core/src/domain/errors";
import { readOnlyQueueAction } from "../packages/core/src/domain/instance";
import {
  applyWebhookEventTransition,
  checkWebhookEventRetry,
  claimWebhookEvent,
  failWebhookEvent,
  finishWebhookEvent,
  queueSendFailedWebhookEvent,
  receiveWebhookEvent,
  requeueWebhookEvent,
  webhookDeliveryAction,
  WebhookEventBusyError,
  webhookEventStatuses,
  type WebhookEvent,
} from "../packages/core/src/domain/webhook";
import { listLimit } from "../packages/core/src/domain/values";
import type { GitHubSyncPorts } from "../packages/core/src/ports/github-sync";
import type { GitHubQueueMessage } from "../packages/core/src/ports/queue";
import type { GitHubDeliveryPorts } from "../packages/core/src/ports/webhook-events";
import { createInMemoryWebhookEventRepository, storedWebhookEvent } from "./support/webhook-events";

const now = "2026-12-01T10:00:00.000Z";
const minutes = (n: number) => new Date(Date.parse(now) + n * 60 * 1000).toISOString();

describe("the webhook event state machine", () => {
  const at = (status: string, fields: Partial<WebhookEvent> = {}) => storedWebhookEvent({ status, ...fields });

  it("receives a new event as queued, at the clock's time", () => {
    expect(
      receiveWebhookEvent(
        {
          id: "e1",
          source: "github",
          scope: "",
          externalId: "d-1",
          projectId: null,
          endpointId: null,
          eventType: "issues.opened",
          payload: "{}",
        },
        now,
      ),
    ).toMatchObject({ status: "queued", receivedAt: now });
  });

  it("lets a consumer take an event not finished and not held, or held past the lease", () => {
    const claimable = webhookEventStatuses.filter(
      (status) => applyWebhookEventTransition(at(status), claimWebhookEvent(now)) !== null,
    );
    expect(claimable).toEqual(["received", "queued", "failed"]);
    expect(applyWebhookEventTransition(at("queued"), claimWebhookEvent(now))).toMatchObject({
      status: "processing",
      processedAt: "2026-12-01 10:00:00",
    });
    const held = at("processing", { processedAt: "2026-12-01 10:00:00" });
    expect(applyWebhookEventTransition(held, claimWebhookEvent(minutes(4)))).toBeNull();
    expect(applyWebhookEventTransition(held, claimWebhookEvent(minutes(6)))).toMatchObject({ status: "processing" });
    expect(applyWebhookEventTransition(at("processed"), claimWebhookEvent(minutes(600)))).toBeNull();
    expect(applyWebhookEventTransition(at("skipped"), claimWebhookEvent(minutes(600)))).toBeNull();
  });

  it("queues again only an event nobody holds and that has not finished", () => {
    for (const status of ["queued", "failed", "received"]) {
      expect(applyWebhookEventTransition(at(status, { error: "x" }), requeueWebhookEvent())).toMatchObject({
        status: "queued",
        error: null,
      });
    }
    for (const status of ["processing", "processed", "skipped"]) {
      expect(applyWebhookEventTransition(at(status), requeueWebhookEvent())).toBeNull();
    }
  });

  it("finishes processed or skipped, and fails with a bounded error", () => {
    const processed = applyWebhookEventTransition(
      at("processing", { error: "old" }),
      finishWebhookEvent({ status: "processed", taskId: "tsk_1" }, now),
    );
    expect(processed).toMatchObject({ status: "processed", error: null, taskId: "tsk_1" });
    expect(
      applyWebhookEventTransition(
        processed!,
        finishWebhookEvent({ status: "skipped", reason: "older_than_applied" }, now),
      ),
    ).toMatchObject({ status: "skipped", error: "older_than_applied", taskId: "tsk_1" });
    expect(
      applyWebhookEventTransition(at("processing"), failWebhookEvent(new Error("x".repeat(5000)), now)),
    ).toMatchObject({ status: "failed", processedAt: "2026-12-01 10:00:00" });
    expect(failWebhookEvent(new Error("x".repeat(5000)), now).set.error).toHaveLength(1000);
    expect(failWebhookEvent("plain", now).set.error).toBe("plain");
    expect(queueSendFailedWebhookEvent(now).set).toMatchObject({ status: "failed", error: "queue_send_failed" });
  });

  it("does nothing with a redelivery of a finished event, and sends the others again", () => {
    expect(webhookDeliveryAction({ repeat: false, event: null })).toBe("send");
    expect(webhookDeliveryAction({ repeat: false, event: at("queued") })).toBe("send");
    expect(webhookDeliveryAction({ repeat: true, event: at("processed") })).toBe("ignore");
    expect(webhookDeliveryAction({ repeat: true, event: at("skipped") })).toBe("ignore");
    for (const status of ["queued", "processing", "failed", "received"]) {
      expect(webhookDeliveryAction({ repeat: true, event: at(status) })).toBe("requeue_and_send");
    }
  });

  it("retries only the project's own failed GitHub events", () => {
    const notFound = new ApplicationError("webhook_event_not_found", 404);
    expect(() => checkWebhookEventRetry(null, "project_1")).toThrow(notFound);
    expect(() => checkWebhookEventRetry(at("failed", { projectId: "other" }), "project_1")).toThrow(notFound);
    expect(() => checkWebhookEventRetry(at("failed", { source: "generic_webhook" }), "project_1")).toThrow(notFound);
    expect(() => checkWebhookEventRetry(at("processed"), "project_1")).toThrow(
      new ApplicationError("webhook_event_not_failed", 409),
    );
    expect(() => checkWebhookEventRetry(at("failed"), "project_1")).not.toThrow();
  });

  it("bounds a list's limit and decides what a read-only instance does with a message", () => {
    expect([null, "", "0", "x", "-5", "7", "500"].map((value) => listLimit(value))).toEqual([
      50, 50, 50, 50, 1, 7, 200,
    ]);
    expect(readOnlyQueueAction("outbox.dispatch")).toEqual({ ack: true });
    expect(readOnlyQueueAction("recurrence.run")).toEqual({ ack: true });
    expect(readOnlyQueueAction("automation.overdue_scan")).toEqual({ ack: true });
    expect(readOnlyQueueAction("github.webhook")).toEqual({ ack: false, retryDelaySeconds: 300 });
    expect(readOnlyQueueAction(undefined)).toEqual({ ack: false, retryDelaySeconds: 300 });
  });
});

function deliveryPorts(options: { queue?: boolean; initial?: WebhookEvent[]; projectId?: string | null } = {}) {
  const { repository, events } = createInMemoryWebhookEventRepository(options.initial);
  const sent: GitHubQueueMessage[] = [];
  let ids = 0;
  const ports: GitHubDeliveryPorts = {
    ids: { create: () => `id_${++ids}` },
    clock: { now: () => now },
    projects: { findIdByRepositoryFullName: vi.fn(async () => options.projectId ?? "project_1") },
    webhookEvents: repository,
    queue: options.queue === false ? null : { send: vi.fn(async (message) => void sent.push(message)) },
    processNow: vi.fn(async () => {}),
    reportError: vi.fn(),
  };
  return { ports, events, sent };
}

const delivery = (deliveryId: string | null = "d-1") => ({
  deliveryId,
  eventName: "issues",
  action: "opened",
  workspaceId: null,
  repositoryFullName: "acme/app",
  rawBody: '{"action":"opened"}',
  payload: { action: "opened" },
});

describe("receiveGitHubDeliveryUseCase", () => {
  it("keeps a delivery once and queues only the event's id", async () => {
    const { ports, events, sent } = deliveryPorts();
    const first = await receiveGitHubDeliveryUseCase(delivery(), ports);
    expect(first).toEqual({ eventId: "id_1", duplicate: false, queued: true, projectId: "project_1" });
    expect(events.get("id_1")).toMatchObject({ status: "queued", eventType: "issues.opened", scope: "" });
    expect(sent).toEqual([
      {
        type: "github.webhook",
        eventId: "id_1",
        deliveryId: "d-1",
        eventName: "issues",
        action: "opened",
        repositoryFullName: "acme/app",
      },
    ]);
  });

  it("does nothing with a redelivery of a finished event, and queues a failed one again", async () => {
    const { ports, events, sent } = deliveryPorts();
    await receiveGitHubDeliveryUseCase(delivery(), ports);
    events.set("id_1", { ...events.get("id_1")!, status: "processed" });
    expect(await receiveGitHubDeliveryUseCase(delivery(), ports)).toMatchObject({ eventId: "id_1", duplicate: true });
    expect(sent).toHaveLength(1);

    events.set("id_1", { ...events.get("id_1")!, status: "failed", error: "boom" });
    await receiveGitHubDeliveryUseCase(delivery(), ports);
    expect(sent).toHaveLength(2);
    expect(events.get("id_1")).toMatchObject({ status: "queued", error: null });
  });

  it("processes at once without a queue, an event another request holds included", async () => {
    const { ports } = deliveryPorts({ queue: false });
    ports.processNow = vi.fn(async (message) => {
      throw new WebhookEventBusyError(message.eventId);
    });
    expect(await receiveGitHubDeliveryUseCase(delivery(), ports)).toMatchObject({ queued: false });
    expect(ports.processNow).toHaveBeenCalledOnce();
    ports.processNow = vi.fn(async () => {
      throw new Error("sync failed");
    });
    await expect(receiveGitHubDeliveryUseCase(delivery("d-2"), ports)).rejects.toThrow("sync failed");
  });

  it("keeps an event the queue refused, failed for the cron to send again", async () => {
    const { ports, events } = deliveryPorts();
    ports.queue!.send = vi.fn(async () => {
      throw new Error("queue down");
    });
    expect(await receiveGitHubDeliveryUseCase(delivery(), ports)).toMatchObject({ duplicate: false });
    expect(events.get("id_1")).toMatchObject({ status: "failed", error: "queue_send_failed" });
  });

  it("sends the payload with the message when nothing is kept, and then a refused send fails the request", async () => {
    const { ports, sent } = deliveryPorts();
    ports.webhookEvents.insertOnce = vi.fn(async () => ({ event: null, repeat: false }));
    const received = await receiveGitHubDeliveryUseCase(delivery(), ports);
    expect(received.eventId).toBe("id_2");
    expect(sent[0]).toMatchObject({ eventId: "id_2", payload: { action: "opened" } });
    ports.queue!.send = vi.fn(async () => {
      throw new Error("queue down");
    });
    await expect(receiveGitHubDeliveryUseCase(delivery(), ports)).rejects.toThrow("queue down");
  });
});

describe("processGitHubEventUseCase", () => {
  const message = (eventId = "evt_1"): GitHubQueueMessage => ({
    type: "github.webhook",
    eventId,
    deliveryId: "d-1",
    eventName: "issues",
    action: "opened",
    repositoryFullName: "acme/app",
  });
  function syncPorts(initial: WebhookEvent[], findProject: () => Promise<string | null> = async () => null) {
    const { repository, events } = createInMemoryWebhookEventRepository(initial);
    const ports = {
      clock: { now: () => now },
      webhookEvents: repository,
      projects: { findIdByRepositoryFullName: vi.fn(findProject) },
    } as unknown as GitHubSyncPorts & { webhookEvents: typeof repository };
    return { ports, events };
  }

  it("processes an event once: a finished one is left as it is", async () => {
    const { ports, events } = syncPorts([storedWebhookEvent({ payloadJson: '{"action":"opened"}' })]);
    await processGitHubEventUseCase(message(), ports);
    expect(events.get("evt_1")).toMatchObject({ status: "skipped", error: "no_project_match" });
    await processGitHubEventUseCase(message(), ports);
    expect(ports.projects.findIdByRepositoryFullName).toHaveBeenCalledOnce();
  });

  it("leaves an event another consumer holds to it", async () => {
    const held = storedWebhookEvent({ status: "processing", processedAt: "2026-12-01 09:58:00" });
    const { ports } = syncPorts([held]);
    await expect(processGitHubEventUseCase(message(), ports)).rejects.toBeInstanceOf(WebhookEventBusyError);
    expect(ports.projects.findIdByRepositoryFullName).not.toHaveBeenCalled();
  });

  it("keeps a failure with the event and throws it for the queue's retries", async () => {
    const { ports, events } = syncPorts([storedWebhookEvent()], async () => {
      throw new Error("database busy");
    });
    await expect(processGitHubEventUseCase(message(), ports)).rejects.toThrow("database busy");
    expect(events.get("evt_1")).toMatchObject({ status: "failed", error: "database busy" });
  });

  it("does nothing for an event that is gone, unless the message carries its payload", async () => {
    const { ports } = syncPorts([]);
    await processGitHubEventUseCase(message("gone"), ports);
    expect(ports.projects.findIdByRepositoryFullName).not.toHaveBeenCalled();
    await processGitHubEventUseCase({ ...message("gone"), payload: { action: "opened" } }, ports);
    expect(ports.projects.findIdByRepositoryFullName).toHaveBeenCalledOnce();
  });
});

describe("retryWebhookEventUseCase and the cron's resend", () => {
  const failed = (fields: Partial<WebhookEvent> = {}) =>
    storedWebhookEvent({
      status: "failed",
      error: "boom",
      payloadJson: JSON.stringify({ action: "labeled", repository: { full_name: "acme/app" } }),
      eventType: "issues.labeled",
      ...fields,
    });

  it("sends a failed event of the project again, for that project only", async () => {
    const { ports, events, sent } = deliveryPorts({ initial: [failed({ scope: "ws_1" })] });
    const result = await retryWebhookEventUseCase({ projectId: "project_1", eventId: "evt_1" }, ports);
    expect(result).toEqual({ queued: true, status: "queued", error: null });
    expect(events.get("evt_1")).toMatchObject({ status: "queued" });
    expect(sent).toEqual([
      {
        type: "github.webhook",
        eventId: "evt_1",
        deliveryId: null,
        eventName: "issues",
        action: "labeled",
        repositoryFullName: "acme/app",
        projectId: "project_1",
        workspaceId: "ws_1",
      },
    ]);
  });

  it("refuses another project's, a generic one and one not failed", async () => {
    const { ports } = deliveryPorts({
      initial: [
        failed(),
        failed({ id: "gen", source: "generic_webhook" }),
        failed({ id: "done", status: "processed" }),
      ],
    });
    await expect(retryWebhookEventUseCase({ projectId: "other", eventId: "evt_1" }, ports)).rejects.toMatchObject({
      code: "webhook_event_not_found",
    });
    await expect(retryWebhookEventUseCase({ projectId: "project_1", eventId: "gen" }, ports)).rejects.toMatchObject({
      code: "webhook_event_not_found",
    });
    await expect(retryWebhookEventUseCase({ projectId: "project_1", eventId: "done" }, ports)).rejects.toMatchObject({
      code: "webhook_event_not_failed",
    });
  });

  it("answers with how the event stands when processing it at once failed", async () => {
    const { ports, events } = deliveryPorts({ queue: false, initial: [failed()] });
    ports.processNow = vi.fn(async () => {
      events.set("evt_1", { ...events.get("evt_1")!, status: "failed", error: "again" });
      throw new Error("again");
    });
    const result = await retryWebhookEventUseCase({ projectId: "project_1", eventId: "evt_1" }, ports);
    expect(result).toEqual({ queued: false, status: "failed", error: "again" });
    expect(ports.reportError).toHaveBeenCalledWith(new Error("again"));
  });

  it("resends the events the queue refused, with a queue only", async () => {
    const initial = [
      failed({ id: "u1", error: "queue_send_failed" }),
      failed({ id: "u2", error: "queue_send_failed", projectId: null }),
      failed({ id: "f1" }),
    ];
    const without = deliveryPorts({ queue: false, initial });
    await resendUnsentGitHubEventsUseCase(without.ports);
    expect(without.ports.processNow).not.toHaveBeenCalled();
    const { ports, sent } = deliveryPorts({ initial });
    await resendUnsentGitHubEventsUseCase(ports);
    expect(sent.map((message) => message.eventId)).toEqual(["u1"]);
  });
});

describe("listing and purging webhook events", () => {
  it("lists through the use case with a bounded limit", async () => {
    const listByProject = vi.fn(async () => []);
    await listWebhookEventsUseCase({ projectId: "p", status: "", limit: "999" }, { webhookEvents: { listByProject } });
    expect(listByProject).toHaveBeenCalledWith("p", null, 200);
  });

  it("purges finished events after 30 days, the others after 7, and generic events without endpoint", async () => {
    const deleteReceivedBefore = vi.fn(async () => {});
    const deleteWithoutEndpoint = vi.fn(async () => {});
    await purgeWebhookEventsUseCase("2026-02-01T00:00:00.000Z", {
      webhookEvents: { deleteReceivedBefore, deleteWithoutEndpoint },
    });
    expect(deleteReceivedBefore.mock.calls).toEqual([
      ["2026-01-02T00:00:00.000Z", { in: ["processed", "skipped"] }],
      ["2026-01-25T00:00:00.000Z", { notIn: ["processed", "skipped"] }],
    ]);
    expect(deleteWithoutEndpoint).toHaveBeenCalledWith("generic.task.create");
  });
});
