import { ApplicationError } from "../../domain/errors";
import { normalizePriority } from "../../domain/task";
import { parseWebhookMapping, stringFrom } from "../../domain/webhook";
import type { GenericWebhookPorts } from "../../ports/generic-webhook";

export type HandleGenericWebhookInput = {
  endpointOrProjectId: string;
  token: string | null;
  payload: Record<string, unknown>;
};

export async function handleGenericWebhookUseCase(input: HandleGenericWebhookInput, ports: GenericWebhookPorts) {
  const endpoint = await authenticatedEndpoint(input, ports);
  const projectId = endpoint.project_id;

  const mapping = parseWebhookMapping(endpoint.mapping_json || null);
  const source = stringFrom(input.payload.source) ?? mapping.source;
  const eventId = ports.ids.create();
  await ports.webhookEvents.recordGenericTaskCreated({
    eventId,
    projectId,
    source,
    endpointId: endpoint.id,
    payload: input.payload,
  });
  // The same path as a task made in the app: history, automations, hooks and one notification.
  const task = await ports.tasks.create({
    eventId,
    projectId,
    title: stringFrom(input.payload.title) ?? "Untitled webhook task",
    description: stringFrom(input.payload.description),
    // As sent (checked as any task's: a wrong one is 400 invalid_priority); else the endpoint's default.
    priority: stringFrom(input.payload.priority) || normalizePriority(mapping.defaultPriority),
    dueOn: stringFrom(input.payload.dueDate) ?? stringFrom(input.payload.due_on),
    source,
    externalUrl: stringFrom(input.payload.externalUrl) ?? stringFrom(input.payload.external_url),
  });

  return { accepted: true, task };
}

/**
 * The endpoint the request may post to. The URL names an endpoint, or (legacy URLs) a project: then the token must be
 * the secret of one of that project's enabled endpoints. A request is never accepted without a valid token.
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

  // Legacy project URL: the same answer whether or not the project exists, so it reveals nothing.
  if (!input.token) throw new ApplicationError("invalid_webhook_token", 401);
  const candidates = await ports.webhookEndpoints.listByProjectId(input.endpointOrProjectId);
  for (const candidate of candidates) {
    if (candidate.enabled && (await ports.tokens.verify(input.token, candidate.secret_hash))) return candidate;
  }
  throw new ApplicationError("invalid_webhook_token", 401);
}
