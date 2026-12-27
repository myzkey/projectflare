import { describe, expect, it, vi } from "vitest";
import { handleGenericWebhookUseCase } from "../packages/core/src/application/usecases/handle-generic-webhook";
import { ApplicationError } from "../packages/core/src/domain/errors";
import type { Task } from "../packages/core/src/domain/task";
import type {
  GenericWebhookPorts,
  GenericWebhookTaskInput,
  WebhookEndpointRecord,
} from "../packages/core/src/ports/generic-webhook";
import { storedWebhookEvent } from "./support/webhook-events";

function createPorts(
  endpoint: WebhookEndpointRecord | null,
  options: { tokenValid?: boolean; projectEndpoints?: WebhookEndpointRecord[] } = {},
) {
  const tasks: GenericWebhookTaskInput[] = [];
  const events: { eventId: string }[] = [];

  const ports: GenericWebhookPorts = {
    ids: {
      create: vi.fn(() => `id_${tasks.length + events.length + 1}`),
    },
    clock: {
      now: vi.fn(() => "2026-06-11T00:00:00.000Z"),
    },
    tokens: {
      verify: vi.fn(async () => options.tokenValid ?? true),
    },
    webhookEndpoints: {
      findById: vi.fn(async () => endpoint),
      listByProjectId: vi.fn(async () => options.projectEndpoints ?? []),
    },
    webhookEvents: {
      insertOnce: vi.fn(async (input) => {
        events.push({ eventId: input.id });
        return { event: storedWebhookEvent({ id: input.id, source: input.source }), repeat: false };
      }),
      transition: vi.fn(async () => true),
      trimEndpoint: vi.fn(async () => {}),
    },
    tasks: {
      create: vi.fn(async (input) => {
        tasks.push(input);
        return { id: "tsk_new", project_id: input.projectId, title: input.title } as Task;
      }),
      find: vi.fn(async () => null),
      createdBy: vi.fn(async () => null),
    },
  };

  return { ports, tasks, events };
}

/** The events marked with the status, each with its task (processed) or error (failed). */
function marked(ports: GenericWebhookPorts, status: "processed" | "failed") {
  return vi
    .mocked(ports.webhookEvents.transition)
    .mock.calls.filter(([, transition]) => transition.set.status === status)
    .map(([eventId, transition]) => [eventId, status === "processed" ? transition.set.taskId : transition.set.error]);
}

describe("handleGenericWebhookUseCase", () => {
  it("creates the mapped task through the app's task creation, as the webhook event's operation", async () => {
    const endpoint: WebhookEndpointRecord = {
      id: "endpoint_1",
      project_id: "project_1",
      name: "Support",
      secret_hash: "hash",
      mapping_json: JSON.stringify({ source: "support", defaultPriority: "urgent" }),
      enabled: 1,
    };
    const { ports, tasks, events } = createPorts(endpoint);

    const result = await handleGenericWebhookUseCase(
      {
        endpointOrProjectId: "endpoint_1",
        token: "secret-token",
        payload: {
          title: "Customer report",
          description: "A mapped webhook payload",
        },
      },
      ports,
    );

    expect(result.accepted).toBe(true);
    expect(result.task).toMatchObject({ id: "tsk_new" });
    expect(tasks).toEqual([
      expect.objectContaining({
        projectId: "project_1",
        title: "Customer report",
        description: "A mapped webhook payload",
        priority: "urgent",
        source: "support",
        eventId: events[0]?.eventId,
      }),
    ]);
    expect(events).toHaveLength(1);
  });

  it("rejects invalid endpoint tokens before creating side effects", async () => {
    const endpoint: WebhookEndpointRecord = {
      id: "endpoint_1",
      project_id: "project_1",
      name: "Support",
      secret_hash: "hash",
      mapping_json: null,
      enabled: 1,
    };
    const { ports, tasks, events } = createPorts(endpoint, { tokenValid: false });

    await expect(
      handleGenericWebhookUseCase(
        {
          endpointOrProjectId: "endpoint_1",
          token: "wrong-token",
          payload: { title: "Should fail" },
        },
        ports,
      ),
    ).rejects.toEqual(new ApplicationError("invalid_webhook_token", 401));

    expect(tasks).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it("reads the body only after the token is checked", async () => {
    const endpoint: WebhookEndpointRecord = {
      id: "endpoint_1",
      project_id: "project_1",
      name: "Support",
      secret_hash: "hash",
      mapping_json: null,
      enabled: 1,
    };
    const refused = createPorts(endpoint, { tokenValid: false });
    const unread = vi.fn(async () => ({ title: "Never read" }));
    await expect(
      handleGenericWebhookUseCase(
        { endpointOrProjectId: "endpoint_1", token: "wrong", payload: unread },
        refused.ports,
      ),
    ).rejects.toEqual(new ApplicationError("invalid_webhook_token", 401));
    expect(unread).not.toHaveBeenCalled();

    const { ports, tasks } = createPorts(endpoint);
    const read = vi.fn(async () => ({ title: "Read after the token" }));
    await handleGenericWebhookUseCase(
      { endpointOrProjectId: "endpoint_1", token: "secret-token", payload: read },
      ports,
    );
    expect(read).toHaveBeenCalledTimes(1);
    expect(tasks).toContainEqual(expect.objectContaining({ title: "Read after the token" }));
  });

  it("refuses a legacy project-id URL unless project URLs are allowed, without looking the project up", async () => {
    const legacyEndpoint: WebhookEndpointRecord = {
      id: "endpoint_legacy",
      project_id: "prj_launch",
      name: "Legacy",
      secret_hash: "hash",
      mapping_json: null,
      enabled: 1,
    };
    const { ports, tasks, events } = createPorts(null, { projectEndpoints: [legacyEndpoint] });

    for (const allowProjectUrls of [undefined, false]) {
      await expect(
        handleGenericWebhookUseCase(
          { endpointOrProjectId: "prj_launch", token: "secret-token", payload: { title: "x" }, allowProjectUrls },
          ports,
        ),
      ).rejects.toEqual(new ApplicationError("invalid_webhook_token", 401));
    }
    expect(ports.webhookEndpoints.listByProjectId).not.toHaveBeenCalled();
    expect(ports.tokens.verify).not.toHaveBeenCalled();
    expect(tasks).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it("accepts an allowed legacy project-id URL only with the token of one of the project's enabled endpoints", async () => {
    const legacyEndpoint: WebhookEndpointRecord = {
      id: "endpoint_legacy",
      project_id: "prj_launch",
      name: "Legacy",
      secret_hash: "hash",
      mapping_json: JSON.stringify({ source: "legacy" }),
      enabled: 1,
    };
    const { ports, tasks } = createPorts(null, { projectEndpoints: [legacyEndpoint] });

    await handleGenericWebhookUseCase(
      {
        endpointOrProjectId: "prj_launch",
        token: "secret-token",
        payload: { title: "Legacy webhook task", priority: "high" },
        allowProjectUrls: true,
      },
      ports,
    );

    expect(ports.webhookEndpoints.listByProjectId).toHaveBeenCalledWith("prj_launch");
    expect(tasks).toContainEqual(
      expect.objectContaining({ projectId: "prj_launch", title: "Legacy webhook task", source: "legacy" }),
    );
  });

  it("refuses an allowed legacy project-id URL without a token, so the legacy path never skips authentication", async () => {
    const { ports, tasks, events } = createPorts(null);

    await expect(
      handleGenericWebhookUseCase(
        { endpointOrProjectId: "prj_launch", token: null, payload: { title: "x" }, allowProjectUrls: true },
        ports,
      ),
    ).rejects.toEqual(new ApplicationError("invalid_webhook_token", 401));
    expect(tasks).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it("refuses an allowed legacy project-id URL whose token matches no enabled endpoint", async () => {
    const disabled: WebhookEndpointRecord = {
      id: "endpoint_off",
      project_id: "prj_launch",
      name: "Off",
      secret_hash: "hash",
      mapping_json: null,
      enabled: 0,
    };
    const { ports, tasks } = createPorts(null, { projectEndpoints: [disabled] });

    await expect(
      handleGenericWebhookUseCase(
        { endpointOrProjectId: "prj_launch", token: "secret-token", payload: { title: "x" }, allowProjectUrls: true },
        ports,
      ),
    ).rejects.toEqual(new ApplicationError("invalid_webhook_token", 401));
    expect(ports.tokens.verify).not.toHaveBeenCalled();
    expect(tasks).toHaveLength(0);
  });

  it("rejects disabled endpoints before token verification", async () => {
    const endpoint: WebhookEndpointRecord = {
      id: "endpoint_disabled",
      project_id: "project_1",
      name: "Disabled",
      secret_hash: "hash",
      mapping_json: null,
      enabled: 0,
    };
    const { ports, tasks, events } = createPorts(endpoint);

    await expect(
      handleGenericWebhookUseCase(
        {
          endpointOrProjectId: "endpoint_disabled",
          token: "secret-token",
          payload: { title: "Should not create" },
        },
        ports,
      ),
    ).rejects.toEqual(new ApplicationError("webhook_endpoint_disabled", 403));

    expect(ports.tokens.verify).not.toHaveBeenCalled();
    expect(tasks).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it("falls back to safe mapping and untitled task defaults", async () => {
    const endpoint: WebhookEndpointRecord = {
      id: "endpoint_bad_mapping",
      project_id: "project_1",
      name: "Bad mapping",
      secret_hash: "hash",
      mapping_json: "{not-json",
      enabled: 1,
    };
    const { ports, tasks } = createPorts(endpoint);

    await handleGenericWebhookUseCase(
      {
        endpointOrProjectId: "endpoint_bad_mapping",
        token: "secret-token",
        payload: {
          priority: "not-a-priority",
          external_url: "https://example.com/ticket/1",
        },
      },
      ports,
    );

    expect(tasks).toContainEqual(
      expect.objectContaining({
        title: "Untitled webhook task",
        // Passed on as sent: task creation refuses it (invalid_priority), as for every way in.
        priority: "not-a-priority",
        source: "generic_webhook",
        externalUrl: "https://example.com/ticket/1",
      }),
    );
  });

  const endpoint: WebhookEndpointRecord = {
    id: "endpoint_1",
    project_id: "project_1",
    name: "Support",
    secret_hash: "hash",
    mapping_json: null,
    enabled: 1,
  };
  const send = (ports: GenericWebhookPorts, payload: Record<string, unknown>, idempotencyKey?: string) =>
    handleGenericWebhookUseCase({ endpointOrProjectId: "endpoint_1", token: "t", payload, idempotencyKey }, ports);

  it("refuses a source or Idempotency-Key past its limit before anything is kept", async () => {
    const { ports, events, tasks } = createPorts(endpoint);
    await expect(send(ports, { title: "x", source: "s".repeat(101) })).rejects.toEqual(
      new ApplicationError("value_too_long", 400, { field: "source" }),
    );
    await expect(send(ports, { title: "x" }, "k".repeat(201))).rejects.toEqual(
      new ApplicationError("value_too_long", 400, { field: "idempotencyKey" }),
    );
    expect(events).toHaveLength(0);
    expect(tasks).toHaveLength(0);
    // At the limits, accepted.
    await send(ports, { title: "x", source: "s".repeat(100) }, "k".repeat(200));
    expect(tasks).toHaveLength(1);
  });

  it("answers a repeat with which task was made, never the task as it is now", async () => {
    const { ports } = createPorts(endpoint);
    ports.webhookEvents.insertOnce = vi.fn(async () => ({
      event: storedWebhookEvent({ id: "evt_1", status: "processed", task_id: "tsk_1" }),
      repeat: true,
    }));
    ports.tasks.find = vi.fn(
      async () =>
        ({
          id: "tsk_1",
          task_key: "SUP-1",
          created_at: "2026-06-11T00:00:00.000Z",
          title: "Renamed later",
          description: "Internal notes",
          assignee_name: "Mia",
        }) as unknown as Task,
    );
    const result = await send(ports, { title: "x" }, "order-1");
    expect(result).toEqual({
      accepted: true,
      duplicate: true,
      task: { id: "tsk_1", task_key: "SUP-1", created_at: "2026-06-11T00:00:00.000Z" },
    });
    expect(ports.tasks.create).not.toHaveBeenCalled();
  });

  it("keeps a task written before a later step failed as the event's, so a repeat makes no second one", async () => {
    const { ports } = createPorts(endpoint);
    ports.tasks.create = vi.fn(async () => {
      throw new Error("follow-up failed");
    });
    ports.tasks.createdBy = vi.fn(async () => "tsk_written");
    ports.tasks.find = vi.fn(async () => ({ id: "tsk_written", task_key: "SUP-2" }) as Task);
    const result = await send(ports, { title: "x" }, "order-2");
    expect(result).toMatchObject({ accepted: true, duplicate: false, task: { id: "tsk_written" } });
    expect(ports.tasks.createdBy).toHaveBeenCalledWith("id_1", "project_1");
    expect(marked(ports, "processed")).toEqual([["id_1", "tsk_written"]]);
    expect(marked(ports, "failed")).toEqual([]);
  });

  it("does not mark the event failed when only recording its task fails; a repeat finds the task", async () => {
    const { ports } = createPorts(endpoint);
    ports.webhookEvents.transition = vi.fn(async (_eventId, transition) => {
      if (transition.set.status === "processed") throw new Error("database busy");
      return true;
    });
    await expect(send(ports, { title: "x" }, "order-3")).rejects.toThrow("database busy");
    expect(marked(ports, "failed")).toEqual([]);

    // The event stayed queued; the repeat finds the task by the event's operation instead of answering 409.
    ports.webhookEvents.transition = vi.fn(async () => true);
    ports.webhookEvents.insertOnce = vi.fn(async () => ({
      event: storedWebhookEvent({ id: "id_1", status: "queued" }),
      repeat: true,
    }));
    ports.tasks.createdBy = vi.fn(async () => "tsk_new");
    const again = await send(ports, { title: "x" }, "order-3");
    expect(again).toEqual({ accepted: true, duplicate: true, task: { id: "tsk_new" } });
    expect(ports.tasks.create).toHaveBeenCalledTimes(1);
    expect(marked(ports, "processed")).toEqual([["id_1", "tsk_new"]]);
  });

  it("marks the event failed when no task was written", async () => {
    const { ports } = createPorts(endpoint);
    ports.tasks.create = vi.fn(async () => {
      throw new ApplicationError("invalid_priority", 400, { field: "priority" });
    });
    await expect(send(ports, { title: "x", priority: "x" })).rejects.toMatchObject({ code: "invalid_priority" });
    expect(marked(ports, "failed")).toEqual([["id_1", "invalid_priority"]]);
  });
});
