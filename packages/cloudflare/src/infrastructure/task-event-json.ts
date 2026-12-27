/**
 * The JSON a task's recorded change travels in with the change's follow-up work: the outbox's payload, an
 * automation's queue message and the message a run keeps to be sent again. Each keeps the names it has always had
 * (snake_case), so messages and rows written before and after a deploy read the same. The one place that knows it.
 */
import type { TaskEvent } from "@projectflare/core/domain/task-history";
import type { AutomationQueueMessage } from "@projectflare/core/ports/queue";

/** An event as JSON where it is kept with a change's follow-up work: the names it has always been sent with. */
export type TaskEventJson = {
  id: string;
  task_id: string;
  project_id: string;
  field: string;
  old_value: unknown;
  new_value: unknown;
  actor_user_id: string | null;
  actor_type: TaskEvent["actorType"];
  source: TaskEvent["source"];
  operation_id: string;
  automation_depth: number;
  occurred_at: string;
  root_operation_id?: string;
};

export function taskEventToJson(event: TaskEvent): TaskEventJson {
  return {
    id: event.id,
    task_id: event.taskId,
    project_id: event.projectId,
    field: event.field,
    old_value: event.oldValue,
    new_value: event.newValue,
    actor_user_id: event.actorUserId,
    actor_type: event.actorType,
    source: event.source,
    operation_id: event.operationId,
    automation_depth: event.automationDepth,
    occurred_at: event.occurredAt,
    ...(event.rootOperationId ? { root_operation_id: event.rootOperationId } : {}),
  };
}

export function taskEventFromJson(json: TaskEventJson): TaskEvent {
  return {
    id: json.id,
    taskId: json.task_id,
    projectId: json.project_id,
    field: json.field,
    oldValue: json.old_value ?? null,
    newValue: json.new_value ?? null,
    actorUserId: json.actor_user_id ?? null,
    actorType: json.actor_type,
    source: json.source,
    operationId: json.operation_id,
    automationDepth: Number(json.automation_depth) || 0,
    occurredAt: json.occurred_at,
    ...(json.root_operation_id ? { rootOperationId: json.root_operation_id } : {}),
  };
}

/** An automation's queue message (and a run's saved message) as JSON: its trigger's events as TaskEventJson. */
export type AutomationQueueMessageJson = Omit<AutomationQueueMessage, "trigger"> & {
  trigger:
    | { kind: "events"; events: TaskEventJson[] }
    | Extract<AutomationQueueMessage["trigger"], { kind: "overdue" }>;
};

export function automationMessageToJson(message: AutomationQueueMessage): AutomationQueueMessageJson {
  const { trigger } = message;
  return trigger.kind === "events"
    ? { ...message, trigger: { kind: "events", events: trigger.events.map(taskEventToJson) } }
    : { ...message, trigger };
}

/** A message read back (from the queue or a run): one whose trigger is not as written is passed on as it is. */
export function automationMessageFromJson(json: AutomationQueueMessageJson): AutomationQueueMessage {
  const { trigger } = json;
  if (trigger?.kind !== "events" || !Array.isArray(trigger.events)) return json as AutomationQueueMessage;
  return { ...json, trigger: { kind: "events", events: trigger.events.map(taskEventFromJson) } };
}

/** The work that follows a saved task change: its events, in the order they were recorded. */
export type TaskChangedPayload = { projectId: string; taskId: string; events: TaskEvent[] };

/** The payload as the outbox's row keeps it. */
export type TaskChangedPayloadJson = { projectId: string; taskId: string; events: TaskEventJson[] };

export function taskChangedPayloadToJson(payload: TaskChangedPayload): TaskChangedPayloadJson {
  return { projectId: payload.projectId, taskId: payload.taskId, events: payload.events.map(taskEventToJson) };
}

/** A `task.changed` row's payload read back. */
export function readTaskChangedPayload(payloadJson: string): TaskChangedPayload {
  const payload = JSON.parse(payloadJson) as TaskChangedPayloadJson;
  return { projectId: payload.projectId, taskId: payload.taskId, events: payload.events.map(taskEventFromJson) };
}
