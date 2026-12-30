/** The Worker's cron (worker.ts `scheduled`): undelivered work and cleanup, then the work that is due. */
import { purgeAiActivityUseCase } from "@projectflare/core/application/usecases/delete-ai-activity";
import { instanceWritableUseCase } from "@projectflare/core/application/usecases/manage-instance";
import {
  purgeWebhookEventsUseCase,
  resendUnsentGitHubEventsUseCase,
} from "@projectflare/core/application/usecases/webhook-events";
import {
  createAiActivityPublishPorts,
  createWebhookEventRepository,
  instanceStatePorts,
} from "../../infrastructure/adapters";
import { systemClock } from "../../infrastructure/clock";
import type { Env } from "../../infrastructure/cloudflare/env";
import { deleteOldAutomationBudgets, resumeStalledAutomations, runOverdueAutomations } from "../jobs/automation-runner";
import { runDueRecurrences } from "../jobs/recurrence-runner";
import { redeliverOutbox } from "../jobs/task-flow";
import { gitHubDeliveryPorts } from "./webhook-intake";

/**
 * Undelivered work and cleanup, the recurring tasks that are due, then automation runs whose worker stopped and rules
 * on overdue tasks. Each step is bounded and its failure is only logged, so one step cannot stop the ones after it
 * (docs/limits.md, "Scheduled work").
 */
export async function runScheduledWork(scoped: Env): Promise<void> {
  // Read-only: no background work changes anything; it is all picked up again after (docs/limits.md).
  if (!(await instanceWritableUseCase(instanceStatePorts(scoped)))) return;
  // The work of task changes that could not be sent (or done, without a queue) when they were saved.
  await redeliverOutbox(scoped).catch((error: unknown) => console.error(error));
  await resendUnsentGitHubEventsUseCase(gitHubDeliveryPorts(scoped)).catch((error: unknown) => console.error(error));
  // Webhook events: finished ones kept 30 days (a repeat within them is recognized), failed or stale ones 7.
  await purgeWebhookEventsUseCase(systemClock.now(), {
    webhookEvents: createWebhookEventRepository(scoped),
  }).catch((error: unknown) => console.error(error));
  await deleteOldAutomationBudgets(scoped).catch((error: unknown) => console.error(error));
  // AI Activity past keeping (90 days without a report), a batch per run (docs/ai-activity.md).
  await purgeAiActivityUseCase(createAiActivityPublishPorts(scoped)).catch((error: unknown) => console.error(error));
  // Before the automation steps, which may wait on webhooks when there is no queue to send them to.
  await runDueRecurrences(scoped).catch((error: unknown) => console.error(error));
  await resumeStalledAutomations(scoped).catch((error: unknown) => console.error(error));
  await runOverdueAutomations(scoped).catch((error: unknown) => console.error(error));
}
