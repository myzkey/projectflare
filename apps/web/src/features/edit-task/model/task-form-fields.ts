import type { TaskFormValues } from "./initial-values";

/**
 * The task form's inputs besides the title and the description, by name: what the form sends and what a draft keeps.
 * A new field of the form goes here, in TaskFormValues (initial-values.ts) and in sentTaskValues (read-task-form.ts).
 */
export const taskFormFields = [
  "status",
  "priority",
  "assigneeUserId",
  "categoryName",
  "newCategoryName",
  "startsOn",
  "dueOn",
  "milestoneName",
  "parentTaskId",
  "tags",
  "progress",
] as const;

export type TaskFormField = (typeof taskFormFields)[number];

/** The form's values, each field as `read` gives its input's text; the progress as a number. */
export function taskFormValuesOf(
  read: (name: TaskFormField) => string,
  rest: Pick<TaskFormValues, "title" | "description" | "assigneeName">,
): TaskFormValues {
  const values = { ...rest } as TaskFormValues;
  for (const name of taskFormFields) {
    if (name === "progress") values.progress = Number(read(name)) || 0;
    else values[name] = read(name);
  }
  return values;
}

/** What the form now holds, read from its inputs; the description comes from the editor. */
export function readTaskFormValues(form: HTMLFormElement, description: string): TaskFormValues {
  const data = new FormData(form);
  const text = (name: string) => {
    const value = data.get(name);
    return typeof value === "string" ? value : "";
  };
  return taskFormValuesOf(text, { title: text("title"), description, assigneeName: "" });
}
