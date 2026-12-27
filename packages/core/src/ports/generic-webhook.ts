import type { Task } from "../domain/task";
import type { Clock } from "./clock";
import type { WebhookEventRepository } from "./webhook-events";

export type WebhookEndpointRecord = {
  id: string;
  project_id: string;
  name: string;
  secret_hash: string;
  mapping_json: string | null;
  enabled: number;
};

/** A task a webhook asks for, as the payload and the endpoint's mapping give it. */
export type GenericWebhookTaskInput = {
  /** The webhook event's id: the change's operation in the task history. */
  eventId: string;
  projectId: string;
  title: string;
  description?: string;
  priority: string;
  dueOn?: string;
  source: string | null;
  externalUrl?: string;
};

export type GenericWebhookPorts = {
  ids: {
    create(): string;
  };
  clock: Clock;
  tokens: {
    verify(token: string, hash: string): Promise<boolean>;
  };
  webhookEndpoints: {
    findById(id: string): Promise<WebhookEndpointRecord | null>;
    /** The project's endpoints, for the legacy URL that names the project instead of an endpoint. */
    listByProjectId(projectId: string): Promise<WebhookEndpointRecord[]>;
  };
  /** Kept once per endpoint and Idempotency-Key (`keepWebhookEvent`), then finished or failed. */
  webhookEvents: Pick<WebhookEventRepository, "insertOnce" | "transition" | "trimEndpoint">;
  tasks: {
    /**
     * Creates the task as the app does: in one of the project's statuses (the first, none being given), with a
     * "created" event, then automations, plugin hooks and the project's notification.
     */
    create(input: GenericWebhookTaskInput): Promise<Task>;
    find(taskId: string): Promise<Task | null>;
    /** The task the event's operation created in the project, if one was written (its "created" history event). */
    createdBy(operationId: string, projectId: string): Promise<string | null>;
  };
};
