import type { WebhookEndpoint } from "../domain/webhook";
import type { Clock } from "./clock";

export type WebhookEndpointStore = {
  listByProject(projectId: string): Promise<WebhookEndpoint[]>;
  create(endpoint: WebhookEndpoint): Promise<void>;
  /** Removes the endpoint only (its events are deleted on their own); false when the project has no such endpoint. */
  delete(projectId: string, endpointId: string): Promise<boolean>;
};

export type WebhookEndpointUseCasePorts = {
  ids: {
    create(): string;
  };
  clock: Clock;
  tokens: {
    create(): string;
    hash(token: string): Promise<string>;
  };
  webhookEndpoints: WebhookEndpointStore;
  /** The events an endpoint received. */
  webhookEvents: {
    deleteByEndpoint(endpointId: string): Promise<void>;
  };
};
