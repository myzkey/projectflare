import { type Task, taskFieldKeys } from "./task";

/** Who changed something, and through which channel: carried into history, audit and automations. */
export type ChangeContext = {
  actorUserId: string | null;
  actorType: "user" | "token" | "system" | "automation";
  source: "ui" | "api" | "mcp" | "webhook" | "automation" | "import";
  operationId: string;
  /** 0 for people; each automation step adds 1. */
  automationDepth: number;
  /** For an automation's change: the operation that started the chain (it bounds the chain's work). */
  rootOperationId?: string;
};

/**
 * One recorded change of a task. `field` is the change's history name (`trackedTaskFields`, or "created"), kept as
 * it is stored: automation triggers and the history's readers match on it.
 */
export type TaskEvent = {
  id: string;
  taskId: string;
  projectId: string;
  field: string;
  oldValue: unknown;
  newValue: unknown;
  actorUserId: string | null;
  actorType: ChangeContext["actorType"];
  source: ChangeContext["source"];
  operationId: string;
  automationDepth: number;
  occurredAt: string;
  /** Set on an automation's changes (`ChangeContext.rootOperationId`); carried with the change's follow-up work. */
  rootOperationId?: string;
  /** The actor's name: filled in when the history is listed. */
  actorName?: string | null;
};

/** The task fields whose changes are recorded. */
export const trackedTaskFields = [
  "title",
  "description",
  "status",
  "priority",
  "assignee_user_id",
  "starts_on",
  "due_on",
  "progress",
  "parent_task_id",
  "category_id",
  "milestone_id",
  "tags",
] as const;
export type TrackedTaskField = (typeof trackedTaskFields)[number];
/** The Task property of each tracked field (`taskFieldKeys`). */
export type TrackedTaskKey = (typeof taskFieldKeys)[TrackedTaskField];

/**
 * Only fields whose value really changed (compared as JSON), never invented: each under its history name (`field`)
 * and its Task property (`key`).
 */
export function taskChanges(before: Task, after: Pick<Task, TrackedTaskKey>) {
  return trackedTaskFields
    .map((field) => ({ field, key: taskFieldKeys[field] }))
    .filter(({ key }) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null))
    .map(({ field, key }) => ({ field, key, oldValue: before[key] ?? null, newValue: after[key] ?? null }));
}

export function taskEventsFor(
  task: Pick<Task, "id" | "projectId">,
  changes: { field: string; oldValue: unknown; newValue: unknown }[],
  context: ChangeContext,
  now: string,
  createId: () => string,
): TaskEvent[] {
  return changes.map((change) => ({
    id: createId(),
    taskId: task.id,
    projectId: task.projectId,
    field: change.field,
    oldValue: change.oldValue,
    newValue: change.newValue,
    actorUserId: context.actorUserId,
    actorType: context.actorType,
    source: context.source,
    operationId: context.operationId,
    automationDepth: context.automationDepth,
    occurredAt: now,
    ...(context.rootOperationId ? { rootOperationId: context.rootOperationId } : {}),
  }));
}

/** A change nobody described (older callers): a person in the app. */
export function defaultChangeContext(actorUserId: string | null, operationId: string): ChangeContext {
  return { actorUserId, actorType: "user", source: "ui", operationId, automationDepth: 0 };
}
