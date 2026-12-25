import type { Task } from "../domain/task";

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
  clock: {
    now(): string;
  };
  tokens: {
    verify(token: string, hash: string): Promise<boolean>;
  };
  webhookEndpoints: {
    findById(id: string): Promise<WebhookEndpointRecord | null>;
    /** The project's endpoints, for the legacy URL that names the project instead of an endpoint. */
    listByProjectId(projectId: string): Promise<WebhookEndpointRecord[]>;
  };
  webhookEvents: {
    recordGenericTaskCreated(input: {
      eventId: string;
      projectId: string;
      source: string | null;
      endpointId: string | null;
      payload: Record<string, unknown>;
    }): Promise<void>;
  };
  tasks: {
    /**
     * Creates the task as the app does: in one of the project's statuses (the first, none being given), with a
     * "created" event, then automations, plugin hooks and the project's notification.
     */
    create(input: GenericWebhookTaskInput): Promise<Task>;
  };
};
