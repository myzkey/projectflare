import { isOpenTask as isOpenStatus, type TaskStatusFlags } from "@projectflare/core/domain/task";
import type { Task, TaskStatusDefinition } from "@/shared/api";

/** A status's flags as the API sends them (0/1) as core's (booleans). */
export function statusFlagsOf(status: Pick<TaskStatusDefinition, "is_done" | "is_archived">): TaskStatusFlags {
  return { isDone: Boolean(status.is_done), isArchived: Boolean(status.is_archived) };
}

/**
 * The flags of a task's status as the task list joins them onto each task (`status_is_done`, `status_is_archived`),
 * or null when the status is no longer defined (both null).
 */
export function taskStatusFlagsOf(task: Pick<Task, "status_is_done" | "status_is_archived">): TaskStatusFlags | null {
  const defined = task.status_is_done != null || task.status_is_archived != null;
  return defined
    ? statusFlagsOf({ is_done: task.status_is_done ?? 0, is_archived: task.status_is_archived ?? 0 })
    : null;
}

/**
 * Whether a task is open, by core's one definition (`isOpenTask`): its status is neither done nor archived, and a
 * task whose status the project deleted is open. Reads the status flags the task list joins onto each task.
 */
export function isOpenTask(task: Pick<Task, "status_is_done" | "status_is_archived">): boolean {
  return isOpenStatus(taskStatusFlagsOf(task));
}
