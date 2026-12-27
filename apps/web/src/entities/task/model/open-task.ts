import { isOpenTask as isOpenStatus } from "@projectflare/core/domain/task";
import type { Task } from "@/shared/api";

/**
 * Whether a task is open, by core's one definition (`isOpenTask`): its status is neither done nor archived, and a
 * task whose status the project deleted is open. Reads the status flags the task list joins onto each task
 * (`status_is_done`, `status_is_archived`: both null when the status is no longer defined).
 */
export function isOpenTask(task: Pick<Task, "status_is_done" | "status_is_archived">): boolean {
  const defined = task.status_is_done != null || task.status_is_archived != null;
  return isOpenStatus(
    defined ? { is_done: task.status_is_done ?? 0, is_archived: task.status_is_archived ?? 0 } : null,
  );
}
