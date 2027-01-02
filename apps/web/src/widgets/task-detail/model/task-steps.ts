import { flattenTasks } from "@/entities/task";
import type { Task } from "@/shared/api";
import { notify } from "@/shared/lib";

/** The order of the task list as it opens: each task followed by its subtasks. */
export function listOrder(tasks: readonly Task[]) {
  return flattenTasks([...tasks]).map((row) => row.task.id);
}

/** J or K before the list was read: reads it, then opens the next or previous task. */
export async function stepAfterLoading(
  loadTasks: () => Promise<Task[]>,
  id: string | undefined,
  key: "j" | "k",
  onOpenTask: (id: string) => void,
) {
  try {
    stepsOf(listOrder(await loadTasks()), id, onOpenTask)[key]?.();
  } catch (error) {
    notify.error(error);
  }
}

/** The previous and the next task in `order`, from the one shown. */
export function stepsOf(order: readonly string[], id: string | undefined, onOpenTask: (id: string) => void) {
  const index = id ? order.indexOf(id) : -1;
  const previous = index > 0 ? order[index - 1] : undefined;
  const next = index >= 0 && index < order.length - 1 ? order[index + 1] : undefined;
  return {
    k: previous ? () => onOpenTask(previous) : undefined,
    j: next ? () => onOpenTask(next) : undefined,
  };
}
