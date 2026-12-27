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
    project_id: input.projectId,
    name,
    secret_hash: tokenHash,
    mapping_json: JSON.stringify({ source, defaultPriority }),
    enabled: 1,
    created_at: now,
    updated_at: now,
  };

  await ports.webhookEndpoints.create(endpoint);
  return {
    ...toPublicEndpoint(endpoint),
    token,
    endpoint_url: new URL(`/api/webhooks/generic/${endpoint.id}`, input.baseUrl).toString(),
  };
}

/** Deletes an endpoint: its token stops working at once. To change a token, make a new endpoint and delete the old. */
export async function deleteWebhookEndpointUseCase(
  input: { projectId: string; endpointId: string },
  ports: WebhookEndpointUseCasePorts,
): Promise<void> {
  if (!(await ports.webhookEndpoints.delete(input.projectId, input.endpointId))) {
    throw new ApplicationError("webhook_endpoint_not_found", 404);
  }
}

function toPublicEndpoint(endpoint: WebhookEndpoint): PublicWebhookEndpoint {
  return { ...endpoint, secret_hash: "stored" };
}
