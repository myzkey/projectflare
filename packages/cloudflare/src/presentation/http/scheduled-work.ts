/** The Worker's cron (worker.ts `scheduled`): undelivered work and cleanup, then the work that is due. */
import { purgeAiActivityUseCase } from "@projectflare/core/application/usecases/delete-ai-activity";
import { instanceWritableUseCase } from "@projectflare/core/application/usecases/manage-instance";
import { scheduledSystemUpdateCheckUseCase } from "@projectflare/core/application/usecases/manage-system-update";
import { sendScheduledVersionReportUseCase } from "@projectflare/core/application/usecases/manage-version-report";
import {
  purgeWebhookEventsUseCase,
  resendUnsentGitHubEventsUseCase,
} from "@projectflare/core/application/usecases/webhook-events";
import {
  createAiActivityPublishPorts,
  createSystemUpdatePorts,
  createVersionReportPorts,
  createWebhookEventRepository,
  instanceStatePorts,
} from "../../infrastructure/adapters";
import { systemClock } from "../../infrastructure/clock";
import { type Env, isManagedMode } from "../../infrastructure/cloudflare/env";
import { deleteOldAutomationBudgets, resumeStalledAutomations, runOverdueAutomations } from "../jobs/automation-runner";
import { runDueRecurrences } from "../jobs/recurrence-runner";
import { redeliverOutbox } from "../jobs/task-flow";
import { gitHubDeliveryPorts } from "./webhook-intake";

/**
 * Undelivered work and cleanup, the recurring tasks that are due, then automation runs whose worker stopped and rules
 * on overdue tasks, the daily check for a new official release, and last the opt-in version report. Each step is bounded and its failure is only logged, so one step cannot stop the ones after it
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
  // The latest official release, at most once a day (docs/updates.md). Last, so that nothing waits on GitHub. Not
  // on a managed instance, whose control plane updates it, as for the check an admin asks for.
  if (!isManagedMode(scoped)) {
    await scheduledSystemUpdateCheckUseCase(createSystemUpdatePorts(scoped)).catch((error: unknown) =>
      console.error(error),
    );
  }
  // The opt-in version report, about once a day and only after an admin's yes (docs/operations.md, "Version
  // report"). The very last step: it may wait a few minutes before it sends, and nothing must wait on it. Its own
  // failures are stored with it, not thrown; it decides itself that a managed instance never reports.
  await sendScheduledVersionReportUseCase(createVersionReportPorts(scoped)).catch((error: unknown) =>
    console.error(error),
  );
}
