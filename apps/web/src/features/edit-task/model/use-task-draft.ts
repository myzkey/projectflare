import { useEffect, useRef, useState } from "react";
import { createDraftStorage, type Draft, discardDraft, loadDraft, writeEmergencyDraft } from "@/shared/lib";
import type { TaskFormValues } from "./initial-values";

const autosaveDelayMs = 600;
let sharedDrafts: ReturnType<typeof createDraftStorage> | null = null;
const drafts = () => (sharedDrafts ??= createDraftStorage());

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
  const [recovery, setRecovery] = useState<{ draft: Draft; conflict: boolean } | null>(null);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const read = useRef(options.read);
  useEffect(() => {
    read.current = options.read;
  });
  const initialJson = JSON.stringify(initial);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void loadDraft(drafts(), key).then((draft) => {
      if (cancelled) return;
      const state = taskDraftRecovery(draft, JSON.parse(initialJson) as TaskFormValues, updatedAt);
      if (state === "discard") void discardDraft(drafts(), key);
      if (draft && (state === "offer" || state === "conflict")) setRecovery({ draft, conflict: state === "conflict" });
    });
    return () => {
      cancelled = true;
    };
  }, [key, ready, initialJson, updatedAt]);

  const current = () => {
    const values = read.current();
    return values ? taskDraftOf(key, values, updatedAt) : null;
  };

  useEffect(() => {
    const flush = () => {
      const draft = dirty.current ? current() : null;
      if (draft) writeEmergencyDraft(draft);
    };
    const onVisibility = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  });
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return {
    recovery,
    /** After each change: saves the draft a moment later. */
    changed() {
      dirty.current = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        const draft = current();
        if (draft)
          void drafts()
            .put(draft)
            .catch(() => undefined);
      }, autosaveDelayMs);
    },
    /** The draft's values, to load into the form; it stays saved until the form is saved or cancelled. */
    restore(): TaskFormValues | null {
      if (!recovery) return null;
      const values = valuesOfTaskDraft(recovery.draft, JSON.parse(initialJson) as TaskFormValues);
      dirty.current = true;
      setRecovery(null);
      return values;
    },
    /** Saved or cancelled: the draft goes. */
    clear() {
      dirty.current = false;
      if (timer.current) clearTimeout(timer.current);
      setRecovery(null);
      void discardDraft(drafts(), key);
    },
  };
}
