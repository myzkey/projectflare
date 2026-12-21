import type { Task } from "@/shared/api";

export const dueGroups = ["overdue", "today", "week", "later", "noDate", "done"] as const;
export type DueGroup = (typeof dueGroups)[number];

const dayMs = 86_400_000;
/** Midnight (UTC) of a YYYY-MM-DD date, as the due dates are calendar days. */
const day = (value: string) => Date.parse(`${value.slice(0, 10)}T00:00:00Z`);

/**
 * Sorts tasks of any project into what is due when, for a person's to-do list: overdue, today, the next 7 days,
 * later, no due date, and done (whose status is a done one in its own project). Groups keep the tasks' order and
 * empty groups are left out.
 */
export function groupTasksByDue(tasks: Task[], now = new Date()): { group: DueGroup; tasks: Task[] }[] {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const groups = new Map<DueGroup, Task[]>(dueGroups.map((group) => [group, []]));
  for (const task of tasks) {
    const group: DueGroup = Number(task.status_is_done)
      ? "done"
      : !task.due_on
        ? "noDate"
        : day(task.due_on) < today
          ? "overdue"
          : day(task.due_on) === today
            ? "today"
            : day(task.due_on) <= today + 7 * dayMs
              ? "week"
              : "later";
    groups.get(group)?.push(task);
  }
  return dueGroups.map((group) => ({ group, tasks: groups.get(group) ?? [] })).filter((entry) => entry.tasks.length);
}
