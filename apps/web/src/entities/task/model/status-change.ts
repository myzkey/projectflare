import { progressAfterStatusChange } from "@projectflare/core/domain/task";
import type { Task, TaskStatusDefinition } from "@/shared/api";
import { statusFlagsOf } from "./open-task";

/**
 * The change that moves a task to a status, with the progress the API gives it (core's
 * `progressAfterStatusChange`), so the change shows at once: into a done status completes it (100); out of one
 * reopens it (a progress of 100 goes back to 0).
 */
export function statusChange(task: Task, statusId: string, statuses: TaskStatusDefinition[]): Partial<Task> {
  const flags = statuses.map((status) => ({ id: status.id, ...statusFlagsOf(status) }));
  const progress = progressAfterStatusChange(task, statusId, flags);
  return progress === null ? { status: statusId } : { status: statusId, progress };
}
