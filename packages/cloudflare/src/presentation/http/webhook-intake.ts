/**
 * Deliveries from GitHub and from generic webhook senders, which sign or carry a token of their own (worker.ts routes
 * them before anyone signs in), and the processing of a GitHub event, in the request or from the queue.
 */
import {
  handleGenericWebhookUseCase,
  type TaskReceipt,
} from "@projectflare/core/application/usecases/handle-generic-webhook";
import {
  processGitHubEventUseCase,
  receiveGitHubDeliveryUseCase,
} from "@projectflare/core/application/usecases/webhook-events";
import { ApplicationError } from "@projectflare/core/domain/errors";
import {
  type GitHubWebhookPayload,
  parseGitHubDelivery,
  repositoryFullNameFromPayload,
} from "@projectflare/core/domain/github";
import { verifyGitHubSignature } from "@projectflare/core/domain/security";
import type { Task } from "@projectflare/core/domain/task";
import type { GitHubQueueMessage } from "@projectflare/core/ports/queue";
import type { GitHubDeliveryPorts } from "@projectflare/core/ports/webhook-events";
import {
  createGenericWebhookPorts,
  createGitHubLinkedProjectRepository,
  createGitHubSyncPorts,
  createGitHubWebhookTargetRepository,
  createWebhookEventRepository,
  refuseDemoOnDeployedWorker,
} from "../../infrastructure/adapters";
import { systemClock } from "../../infrastructure/clock";
import { type Env, isDevelopmentMode } from "../../infrastructure/cloudflare/env";
import { createTaskFrom, notifyProject, updateTask } from "../actions";
import { presentTask } from "../task-presenter";
import { readJsonObject } from "./request-body";
import { jsonError } from "./responses";

/**
 * A GitHub delivery: to the installation-wide URL (signed with GITHUB_WEBHOOK_SECRET; the organization that recorded
 * the repository gets it), or to an organization's own URL, `integrationId` (signed with that organization's secret;
 * only its own repositories get it).
 */
export async function handleGitHubWebhook(request: Request, env: Env, integrationId?: string) {
  let workspaceId: string | null = null;
  let secret = env.GITHUB_WEBHOOK_SECRET;
  if (integrationId !== undefined) {
    // Checked before the body is read. An unknown URL is answered as a wrong signature: it does not say which exist.
    const target = await createGitHubWebhookTargetRepository(env).find(integrationId);
    if (!target) return jsonError("invalid_github_signature", 401);
    workspaceId = target.workspaceId;
    secret = target.secret;
  }
  const rawBody = await request.text();
  const signature = request.headers.get("X-Hub-Signature-256");

  if (secret) {
    const verified = await verifyGitHubSignature(rawBody, signature, secret);
    if (!verified) return jsonError("invalid_github_signature", 401);
  } else if (!isDevelopmentMode(env)) {
    // Without a secret anyone could post events: a deployed Worker refuses them until the secret is set.
    return jsonError("github_webhook_secret_not_configured", 503);
  }

  refuseDemoOnDeployedWorker(env);
  let payload: GitHubWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as GitHubWebhookPayload;
  } catch {
    return jsonError("invalid_json", 400);
  }
  // Valid JSON that is not an object (null, a number, a list) is no delivery: refused, not a 500 below.
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return jsonError("invalid_json", 400);
  // Stored with the event: checked, once the signature says GitHub sent them.
  const delivery = parseGitHubDelivery({
    event: request.headers.get("X-GitHub-Event"),
    deliveryId: request.headers.get("X-GitHub-Delivery"),
    action: payload.action,
  });
  const { event: eventName, deliveryId } = delivery;
  const repositoryFullName = payload.repository?.full_name || repositoryFullNameFromPayload(payload);
  const received = await receiveGitHubDeliveryUseCase(
    { deliveryId, eventName, action: delivery.action, workspaceId, repositoryFullName, rawBody, payload },
    gitHubDeliveryPorts(env),
  );

  return {
    accepted: true,
    eventId: received.eventId,
    duplicate: received.duplicate,
    queued: received.queued,
    repositoryFullName,
    projectId: received.projectId,
    signatureVerified: Boolean(secret),
  };
}

/**
 * The GitHub delivery use cases' ports: the queue (none: each event is processed in the request), and the events.
 * A message that could not be queued is logged here; the use case keeps the event for the cron.
 */
export function gitHubDeliveryPorts(env: Env): GitHubDeliveryPorts {
  const queue = env.PROJECTFLARE_QUEUE;
  return {
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
    projects: createGitHubLinkedProjectRepository(env),
    webhookEvents: createWebhookEventRepository(env),
    queue: queue
      ? {
          send: async (message) => {
            try {
              await queue.send(message);
            } catch (error) {
              console.error(`github event ${message.eventId} not queued`, error);
              throw error;
            }
          },
        }
      : null,
    processNow: (message) => processGitHubQueueMessage(env, message),
    reportError: (error) => console.error(error),
  };
}

/** A queued GitHub event: processed through the app's task changes, as the event's operation. */
export async function processGitHubQueueMessage(env: Env, message: GitHubQueueMessage) {
  await processGitHubEventUseCase(
    message,
    createGitHubSyncPorts(
      env,
      (projectId, input) => notifyProject(env, projectId, input),
      async (taskId, patch) => void (await updateTask(env, taskId, patch, webhookContext(message.eventId))),
      async (input) =>
        (
          await createTaskFrom(
            env,
            input.projectId,
            {
              title: input.title,
              description: input.description,
              status: input.status,
              progress: input.progress,
              source: "github",
              external_url: input.issueUrl,
              github_issue_url: input.issueUrl,
            },
            webhookContext(message.eventId),
          )
        ).id,
    ),
  );
}

/** A change made by a webhook (GitHub, or a generic endpoint): no person, one operation per event. */
function webhookContext(eventId: string) {
  return {
    actorUserId: null,
    actorType: "system" as const,
    source: "webhook" as const,
    operationId: eventId,
    automationDepth: 0,
  };
}

export async function handleGenericWebhook(request: Request, env: Env, projectId: string) {
  try {
    const result = await handleGenericWebhookUseCase(
      {
        endpointOrProjectId: projectId,
        token: bearerTokenFromRequest(request),
        // Read once the token is checked: the body of a sender without a valid token is never parsed.
        payload: () => readJsonObject<Record<string, unknown>>(request),
        idempotencyKey: request.headers.get("idempotency-key"),
        allowProjectUrls: env.GENERIC_WEBHOOK_PROJECT_URLS?.trim() === "true",
      },
      createGenericWebhookPorts(env, (input) =>
        createTaskFrom(
          env,
          input.projectId,
          {
            title: input.title,
            description: input.description,
            priority: input.priority,
            due_on: input.dueOn,
            source: input.source,
            external_url: input.externalUrl,
          },
          webhookContext(input.eventId),
        ),
      ),
    );
    return { ...result, task: presentWebhookTask(result.task) };
  } catch (error) {
    if (error instanceof ApplicationError) return jsonError(error.code, error.status, error.details);
    throw error;
  }
}

/** The task a webhook made, as JSON; a repeat's answer names the task the first request made (id, key, when). */
function presentWebhookTask(task: Task | TaskReceipt) {
  if ("projectId" in task) return presentTask(task);
  return task.createdAt === undefined
    ? { id: task.id }
    : { id: task.id, task_key: task.taskKey ?? null, created_at: task.createdAt };
}

function bearerTokenFromRequest(request: Request): string | null {
  const auth = request.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return request.headers.get("x-projectflare-token");
}
