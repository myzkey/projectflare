import { isOpenTask, isOverdue, isReviewStatus } from "@projectflare/core/domain/task";
import type { Task, TaskStatusDefinition } from "@/shared/api";
import { dayValue, localDay } from "./calendar-day";
import { statusFlagsOf } from "./open-task";

export const taskFilters = ["all", "open", "review", "dueSoon", "overdue", "done"] as const;
export type TaskFilter = (typeof taskFilters)[number];

const dayMs = 86_400_000;
/** How many days ahead a due date counts as "due soon". */
export const dueSoonDays = 4;

export type DueState = "overdue" | "soon" | "normal" | "none";

export function createTaskClassifier(statuses: TaskStatusDefinition[], now = new Date()) {
  const doneStatuses = new Set(statuses.filter((status) => status.is_done).map((status) => status.id));
  // Core's rule: the statuses the project marked as review (never guessed from a name).
  const reviewStatuses = new Set(
    statuses.filter((status) => isReviewStatus({ isReview: Boolean(status.is_review) })).map((status) => status.id),
  );
  const today = localDay(now);
  const lastSoonDay = dayValue(today) + dueSoonDays * dayMs;

  const isDone = (task: Task) => doneStatuses.has(task.status);
  // Core's one definition: neither done nor archived; a status the project deleted is open.
  const flags = new Map(statuses.map((status) => [status.id, statusFlagsOf(status)]));
  const statusOf = (task: Task) => flags.get(task.status) ?? null;
  const isOpen = (task: Task) => isOpenTask(statusOf(task));

  const dueState = (task: Task): DueState => {
    if (!task.due_on) return "none";
    if (!isOpen(task)) return "normal";
    const due = task.due_on.slice(0, 10);
    if (isOverdue(due, today, statusOf(task))) return "overdue";
    if (dayValue(due) <= lastSoonDay) return "soon";
    return "normal";
  };

  const matches: Record<TaskFilter, (task: Task) => boolean> = {
    all: () => true,
    open: isOpen,
    review: (task) => reviewStatuses.has(task.status),
    dueSoon: (task) => dueState(task) === "soon",
    overdue: (task) => dueState(task) === "overdue",
    done: isDone,
  };

  return { matches, dueState };
}

export function countTasks(tasks: Task[], matches: Record<TaskFilter, (task: Task) => boolean>) {
  return Object.fromEntries(taskFilters.map((filter) => [filter, tasks.filter(matches[filter]).length])) as Record<
    TaskFilter,
    number
  >;
}
