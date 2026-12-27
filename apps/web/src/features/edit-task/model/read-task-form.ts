import type { Task } from "@/shared/api";
import type { TaskFormValues as OpenedTaskValues } from "./initial-values";

/** What the form sends; the API accepts the same fields for creating and updating a task. */
export type TaskFormValues = {
  title: string;
  description: string;
  status: string;
  priority: string;
  /** A project member's id, or null for unassigned. */
  assigneeUserId: string | null;
  categoryName: string;
  milestoneName: string;
  parentTaskId: string;
  tags: string;
  startsOn: string | null;
  dueOn: string | null;
  progress: number;
};

/** The category select's choice that asks for a new name (a category's name is trimmed, so none starts with a space). */
export const newCategoryValue = " new";

export function readTaskForm(form: HTMLFormElement): TaskFormValues {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? "").trim();
  return {
    title: text("title"),
    description: String(data.get("description") ?? ""),
    status: text("status"),
    priority: text("priority"),
    assigneeUserId: text("assigneeUserId") || null,
    // "+ New category…" names one to make; the API makes a category it does not know yet.
    categoryName: data.get("categoryName") === newCategoryValue ? text("newCategoryName") : text("categoryName"),
    milestoneName: text("milestoneName"),
    parentTaskId: text("parentTaskId"),
    tags: text("tags"),
    startsOn: text("startsOn") || null,
    dueOn: text("dueOn") || null,
    progress: Math.min(100, Math.max(0, Number(text("progress")) || 0)),
  };
}

/** Ids of a task and everything under it: none of them can become its parent. */
export function selfAndDescendants(task: Task | null, tasks: Task[]) {
  const ids = new Set<string>();
  if (!task) return ids;
  const visit = (id: string) => {
    ids.add(id);
    for (const child of tasks) if (child.parent_task_id === id && !ids.has(child.id)) visit(child.id);
  };
  visit(task.id);
  return ids;
}

/** What the form opened with, as it would send it. */
function asSent(opened: OpenedTaskValues): TaskFormValues {
  return {
    title: opened.title.trim(),
    description: opened.description,
    status: opened.status,
    priority: opened.priority,
    assigneeUserId: opened.assigneeUserId || null,
    categoryName: opened.categoryName,
    milestoneName: opened.milestoneName,
    parentTaskId: opened.parentTaskId,
    tags: opened.tags.trim(),
    startsOn: opened.startsOn || null,
    dueOn: opened.dueOn || null,
    progress: opened.progress,
  };
}

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Of what an edit form sends, only the fields that differ from what it opened with. Another person's change to a
 * field this form did not touch is then kept, not put back to the value the form showed when it opened.
 */
export function changedTaskFields(submitted: TaskFormValues, opened: OpenedTaskValues): Partial<TaskFormValues> {
  const before = asSent(opened);
  return Object.fromEntries(
    (Object.keys(submitted) as (keyof TaskFormValues)[])
      .filter((key) => !sameValue(submitted[key], before[key]))
      .map((key) => [key, submitted[key]]),
  );
}

/**
 * Of the fields an edit changed, those someone else changed meanwhile to another value (`current`: the task as it
 * is now, in the form's terms): saving them would overwrite that change. A change to another field is no conflict.
 */
export function conflictingTaskFields(
  changed: Partial<TaskFormValues>,
  opened: OpenedTaskValues,
  current: OpenedTaskValues,
): (keyof TaskFormValues)[] {
  const theirs = changedTaskFields(asSent(current), opened);
  return (Object.keys(changed) as (keyof TaskFormValues)[]).filter(
    (key) => key in theirs && !sameValue(changed[key], theirs[key]),
  );
}
