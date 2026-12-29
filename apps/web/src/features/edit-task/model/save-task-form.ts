import type { SaveTaskVariables } from "@/entities/task";
import type { Task } from "@/shared/api";
import { initialTaskValues, type TaskFormValues } from "./initial-values";
import { changedTaskFields, conflictingTaskFields, readTaskForm } from "./read-task-form";

/**
 * What saving the form sends: a new task whole; for the task edited, only the fields that differ from what the form
 * opened with, against the version it opened.
 */
export function saveTaskForm(
  form: HTMLFormElement,
  task: Task | null,
  opened: { values: TaskFormValues; version: number | undefined },
): SaveTaskVariables {
  const submitted = readTaskForm(form);
  const changed = task ? changedTaskFields(submitted, opened.values) : null;
  if (!changed) return { taskId: null, values: submitted };
  return {
    taskId: task?.id ?? null,
    values: changed,
    // Someone else's change to a field this edit changed too is not overwritten: the server refuses it (shown as a
    // conflict). A change to other fields only is kept, and this edit saved over it.
    expectedVersion: opened.version,
    mergeable: (current) =>
      conflictingTaskFields(changed, opened.values, initialTaskValues({ task: current })).length === 0,
  };
}
