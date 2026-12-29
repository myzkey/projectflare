import {
  changedTaskFields as changedFields,
  conflictingTaskFields as conflictingFields,
} from "@projectflare/core/domain/task-edit-conflict";
import type { Task } from "@/shared/api";
import type { TaskFormValues } from "./initial-values";
import { readTaskFormValues } from "./task-form-fields";

/** What the form sends; the API accepts the same fields for creating and updating a task. */
export type SentTaskValues = {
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

/** What the form sends, read from its inputs. */
export function readTaskForm(form: HTMLFormElement): SentTaskValues {
  const description = new FormData(form).get("description");
  return sentTaskValues(readTaskFormValues(form, typeof description === "string" ? description : ""));
}

/** The form's values as it sends them: trimmed, empty choices as null, the progress within 0 to 100. */
function sentTaskValues(values: TaskFormValues): SentTaskValues {
  return {
    title: values.title.trim(),
    description: values.description,
    status: values.status.trim(),
    priority: values.priority.trim(),
    assigneeUserId: values.assigneeUserId.trim() || null,
    // "+ New category…" names one to make; the API makes a category it does not know yet.
    categoryName: (values.categoryName === newCategoryValue
      ? (values.newCategoryName ?? "")
      : values.categoryName
    ).trim(),
    milestoneName: values.milestoneName.trim(),
    parentTaskId: values.parentTaskId.trim(),
    tags: values.tags.trim(),
    startsOn: values.startsOn.trim() || null,
    dueOn: values.dueOn.trim() || null,
    progress: Math.min(100, Math.max(0, values.progress)),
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

/**
 * Of what an edit form sends, only the fields that differ from what it opened with. Another person's change to a
 * field this form did not touch is then kept, not put back to the value the form showed when it opened.
 */
export function changedTaskFields(submitted: SentTaskValues, opened: TaskFormValues): Partial<SentTaskValues> {
  return changedFields(submitted, sentTaskValues(opened));
}

/** Of the fields an edit changed, those someone else changed meanwhile to another value (see core's rule). */
export function conflictingTaskFields(
  changed: Partial<SentTaskValues>,
  opened: TaskFormValues,
  current: TaskFormValues,
): string[] {
  return conflictingFields({ opened: sentTaskValues(opened), mine: changed, current: sentTaskValues(current) });
}
