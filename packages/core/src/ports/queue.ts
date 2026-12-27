import type { AutomationTriggerInput } from "../domain/automation";
import type { GitHubWebhookPayload } from "../domain/github";

export type GitHubQueueMessage = {
  type: "github.webhook";
  eventId: string;
  deliveryId: string | null;
  eventName: string;
  action: string | null;
  repositoryFullName: string | null;
  /** Set by a retry: the project it was allowed for. The event is skipped if the repository now feeds another. */
  projectId?: string | null;
  /** Sent to an organization's own webhook URL: only that organization's repositories match. */
  workspaceId?: string | null;
  /** Only in messages sent before payloads stayed in webhook_events (a queue message holds at most 128 KB). */
  payload?: GitHubWebhookPayload;
};

export type GenericWebhookQueueMessage = {
  type: "generic.task.created";
  projectId: string;
  taskId: string;
  source: string | null;
};

/** Evaluate a project's automation rules for the events of one change (or an overdue task). */
export type AutomationQueueMessage = {
  type: "automation.evaluate";
  projectId: string;
  taskId: string;
  trigger: AutomationTriggerInput;
  /** Only this rule: a stalled run sent again by the cron resumes, and other rules are not evaluated again. */
  ruleId?: string;
};

/** No longer sent (each cron pass is bounded and the next goes on): still accepted, and ignored, for one release. */
export type AutomationOverdueScanMessage = {
  type: "automation.overdue_scan";
  today: string;
  after: { dueOn: string; id: string };
};

/** The work of a saved task change, kept in outbox_messages: the message carries only the row's id. */
export type OutboxQueueMessage = {
  type: "outbox.dispatch";
  id: string;
};

/** Make the task of one occurrence of a recurrence (sent by the hourly cron; docs/recurring-tasks.md). */
export type RecurrenceQueueMessage = {
  type: "recurrence.run";
  recurrenceId: string;
  /** The occurrence's local date (YYYY-MM-DD) in the recurrence's time zone. */
  occurrenceDate: string;
};

export type ProjectFlareQueueMessage =
  | GitHubQueueMessage
  | GenericWebhookQueueMessage
  | AutomationQueueMessage
  | AutomationOverdueScanMessage
  | OutboxQueueMessage
  | RecurrenceQueueMessage;
