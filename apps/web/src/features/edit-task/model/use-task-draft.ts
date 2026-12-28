import { type Draft, useDraft } from "@/shared/lib";
import type { TaskFormValues } from "./initial-values";

/** The fields a draft keeps besides the title and the description: everything the form sends. */
const fieldNames = [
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

/** What the form now holds, read from its inputs; the description comes from the editor. */
export function readTaskFormValues(form: HTMLFormElement, description: string): TaskFormValues {
  const data = new FormData(form);
  const text = (name: string) => {
    const value = data.get(name);
    return typeof value === "string" ? value : "";
  };
  return {
    title: text("title"),
    description,
    status: text("status"),
    priority: text("priority"),
    assigneeUserId: text("assigneeUserId"),
    assigneeName: "",
    categoryName: text("categoryName"),
    newCategoryName: text("newCategoryName"),
    startsOn: text("startsOn"),
    dueOn: text("dueOn"),
    milestoneName: text("milestoneName"),
    parentTaskId: text("parentTaskId"),
    tags: text("tags"),
    progress: Number(text("progress")) || 0,
  };
}

export function taskDraftOf(key: string, values: TaskFormValues, baseUpdatedAt: string | null): Draft {
  const fields: Record<string, string> = {};
  for (const name of fieldNames) fields[name] = String(values[name] ?? "");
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
  const fields = draft.fields ?? {};
  const field = (name: (typeof fieldNames)[number]) => fields[name] ?? String(initial[name] ?? "");
  return {
    ...initial,
    title: draft.title,
    description: draft.markdown,
    status: field("status"),
    priority: field("priority"),
    assigneeUserId: field("assigneeUserId"),
    assigneeName: field("assigneeUserId") === initial.assigneeUserId ? initial.assigneeName : "",
    categoryName: field("categoryName"),
    newCategoryName: field("newCategoryName"),
    startsOn: field("startsOn"),
    dueOn: field("dueOn"),
    milestoneName: field("milestoneName"),
    parentTaskId: field("parentTaskId"),
    tags: field("tags"),
    progress: Number(field("progress")) || 0,
  };
}

/**
 * What to do with a task draft found on opening the form: "discard" when it holds what the form starts with,
 * "conflict" when the task changed on the server after the draft started, else "offer".
 */
export function taskDraftRecovery(
  draft: Draft | null,
  initial: TaskFormValues,
  updatedAt: string | null,
): "none" | "discard" | "offer" | "conflict" {
  if (!draft) return "none";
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
