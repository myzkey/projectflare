import { ApplicationError } from "../../domain/errors";
import { type PublicWebhookEndpoint, parseWebhookEndpointInput, type WebhookEndpoint } from "../../domain/webhook";
import type { WebhookEndpointUseCasePorts } from "../../ports/webhook-endpoints";

export async function listWebhookEndpointsUseCase(
  projectId: string,
  ports: WebhookEndpointUseCasePorts,
): Promise<PublicWebhookEndpoint[]> {
  const endpoints = await ports.webhookEndpoints.listByProject(projectId);
  return endpoints.map(toPublicEndpoint);
}

export async function createWebhookEndpointUseCase(
  input: {
    projectId: string;
    baseUrl: string;
    name?: unknown;
    source?: unknown;
    defaultPriority?: unknown;
  },
  ports: WebhookEndpointUseCasePorts,
): Promise<PublicWebhookEndpoint> {
  const { name, source, defaultPriority } = parseWebhookEndpointInput(input);
  const token = ports.tokens.create();
  const tokenHash = await ports.tokens.hash(token);
  const now = ports.clock.now();
  const endpoint: WebhookEndpoint = {
    id: ports.ids.create(),
    projectId: input.projectId,
    name,
    secretHash: tokenHash,
    mappingJson: JSON.stringify({ source, defaultPriority }),
    enabled: true,
    createdAt: now,
    updatedAt: now,
  };

  await ports.webhookEndpoints.create(endpoint);
  return {
    ...toPublicEndpoint(endpoint),
    token,
    endpointUrl: new URL(`/api/webhooks/generic/${endpoint.id}`, input.baseUrl).toString(),
  };
}

/**
 * Deletes an endpoint: its token stops working at once. To change a token, make a new endpoint and delete the old.
 * The events it received go with it (the schema would only unlink them); the cron removes any left over.
 */
export async function deleteWebhookEndpointUseCase(
  input: { projectId: string; endpointId: string },
  ports: WebhookEndpointUseCasePorts,
): Promise<void> {
  const endpoints = await ports.webhookEndpoints.listByProject(input.projectId);
  if (!endpoints.some((endpoint) => endpoint.id === input.endpointId)) {
    throw new ApplicationError("webhook_endpoint_not_found", 404);
  }
  await ports.webhookEvents.deleteByEndpoint(input.endpointId);
  if (!(await ports.webhookEndpoints.delete(input.projectId, input.endpointId))) {
    throw new ApplicationError("webhook_endpoint_not_found", 404);
  }
}

function toPublicEndpoint({ secretHash: _secretHash, ...endpoint }: WebhookEndpoint): PublicWebhookEndpoint {
  return endpoint;
}
