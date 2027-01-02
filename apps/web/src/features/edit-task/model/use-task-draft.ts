import { type Draft, useDraft } from "@/shared/lib";
import type { TaskFormValues } from "./initial-values";
import { taskFormFields, taskFormValuesOf, type TaskFormField } from "./task-form-fields";

export function taskDraftOf(key: string, values: TaskFormValues, baseUpdatedAt: string | null): Draft {
  const fields: Record<string, string> = {};
  for (const name of taskFormFields) fields[name] = String(values[name] ?? "");
  return {
    key,
    title: values.title,
    markdown: values.description,
    fields,
    baseRevision: null,
    baseUpdatedAt,
    updatedAt: Date.now(),
  };
}

export function valuesOfTaskDraft(draft: Draft, initial: TaskFormValues): TaskFormValues {
  const field = (name: TaskFormField) => draft.fields?.[name] ?? String(initial[name] ?? "");
  return {
    ...initial,
    ...taskFormValuesOf(field, {
      title: draft.title,
      description: draft.markdown,
      assigneeName: field("assigneeUserId") === initial.assigneeUserId ? initial.assigneeName : "",
    }),
  };
}

/**
 * What to do with a task draft found on opening the form: "discard" when it holds what the form starts with (or is
 * not a task form's draft: it has no fields), "conflict" when the task changed on the server after the draft
 * started, else "offer".
 */
export function taskDraftRecovery(
  draft: Draft | null,
  initial: TaskFormValues,
  updatedAt: string | null,
): "none" | "discard" | "offer" | "conflict" {
  if (!draft) return "none";
  if (!draft.fields) return "discard";
  const same = (a: TaskFormValues) => JSON.stringify(taskDraftOf("", a, null).fields) + a.title + "\n" + a.description;
  if (same(valuesOfTaskDraft(draft, initial)) === same(initial)) return "discard";
  if (draft.baseUpdatedAt && updatedAt && draft.baseUpdatedAt < updatedAt) return "conflict";
  return "offer";
}

/**
 * Keeps a task form's unsaved input as a draft (IndexedDB while typing, localStorage when the page is hidden or
 * closed; see draft-store) and offers it back on the next visit. `ready` waits for what the form starts with
 * (the task, the statuses), so a draft is compared with the right values.
 */
export function useTaskDraft(options: {
  key: string;
  initial: TaskFormValues;
  updatedAt: string | null;
  ready: boolean;
  read(): TaskFormValues | null;
}) {
  const { key, initial, updatedAt, ready } = options;
  const initialJson = JSON.stringify(initial);
  const initialValues = () => JSON.parse(initialJson) as TaskFormValues;
  const draft = useDraft({
    key,
    ready,
    startsWith: `${initialJson}\n${updatedAt ?? ""}`,
    recover: (found) => taskDraftRecovery(found, initialValues(), updatedAt),
    read() {
      const values = options.read();
      return values ? taskDraftOf(key, values, updatedAt) : null;
    },
  });

  return {
    recovery: draft.recovery,
    changed: draft.changed,
    /** The draft's values, to load into the form; it stays saved until the form is saved or cancelled. */
    restore(): TaskFormValues | null {
      const restored = draft.restore();
      return restored ? valuesOfTaskDraft(restored, initialValues()) : null;
    },
    clear: draft.clear,
  };
}
