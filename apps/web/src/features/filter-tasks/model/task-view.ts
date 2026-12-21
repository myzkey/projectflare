import type { Task } from "@/shared/api";

export const taskSorts = ["default", "due", "priority", "title"] as const;
export type TaskSort = (typeof taskSorts)[number];

export const taskGroupings = ["status", "milestone", "category", "assignee", "none"] as const;
export type TaskGrouping = (typeof taskGroupings)[number];

const priorityRank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

/** Tasks in the chosen order; "default" keeps the API's. Equal tasks keep their order. */
export function sortTasks(tasks: Task[], sort: TaskSort, locale = "en"): Task[] {
  if (sort === "default") return tasks;
  const sorted = [...tasks];
  if (sort === "due") {
    // Undated tasks last.
    sorted.sort((a, b) => (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999"));
  } else if (sort === "priority") {
    sorted.sort((a, b) => (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2));
  } else {
    const collator = new Intl.Collator(locale);
    sorted.sort((a, b) => collator.compare(a.title, b.title));
  }
  return sorted;
}

/** Whether a task is someone's: "all", "me" (`meId`), "none" (unassigned) or a member's id. */
export function matchesAssignee(task: Task, assignee: string, meId: string | null) {
  if (assignee === "all") return true;
  if (assignee === "none") return !task.assignee_user_id;
  if (assignee === "me") return Boolean(meId) && task.assignee_user_id === meId;
  return task.assignee_user_id === assignee;
}

/** The people tasks are assigned to, by name, for the assignee filter. */
export function taskAssignees(tasks: Task[]): Array<{ id: string; name: string }> {
  const people = new Map<string, string>();
  for (const task of tasks) {
    if (task.assignee_user_id && !people.has(task.assignee_user_id)) {
      people.set(task.assignee_user_id, task.assignee_name || task.assignee_user_id);
    }
  }
  return [...people].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}
