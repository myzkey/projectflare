import { useRef, useState } from "react";
import type { Task } from "@/shared/api";
import type { TaskFormValues } from "./initial-values";

/** The selects that follow what the form starts with until one is chosen (their options may come later too). */
type ChosenFields = Partial<Pick<TaskFormValues, "status" | "priority" | "assigneeUserId" | "parentTaskId">>;

/**
 * What the task form holds between what it starts with and what is typed. Data arriving later (the statuses, the
 * description, a template or a task to copy) does not start the form again: what was typed stays. An input not typed
 * in follows its new default value, a select not chosen in too, and the description editor starts again with a new
 * description until something is typed in it.
 */
export function useTaskFormState(task: Task | null, initial: TaskFormValues, descriptionPending: boolean) {
  // Unsaved input is kept as a draft and offered back on the next visit; restoring it starts the form again.
  const [restored, setRestored] = useState<{ values: TaskFormValues; version: number } | null>(null);
  const values = restored?.values ?? initial;
  const formKey = `${task?.id ?? "new"}-${restored?.version ?? 0}`;
  // What this form opened with, and the version it was: an edit sends only what differs from it (the task may
  // refresh meanwhile), against that version. The description is taken in when it comes.
  const openedKey = `${formKey}-${descriptionPending ? "partial" : "whole"}`;
  const [opened, setOpened] = useState({ key: openedKey, values, version: task?.version });
  if (opened.key !== openedKey) setOpened({ key: openedKey, values, version: task?.version });
  // Typed in the description: kept, not replaced by a description that comes later.
  const [descriptionTyped, setDescriptionTyped] = useState(false);
  const [shownDescription, setShownDescription] = useState({ value: values.description, version: 0 });
  if (!descriptionTyped && shownDescription.value !== values.description)
    setShownDescription({ value: values.description, version: shownDescription.version + 1 });
  // A select shows what the form starts with until something is chosen in it: the value may come before its option
  // (the statuses, the members, the task list) or after the select (a template, a task to copy).
  const [chosen, setChosen] = useState<ChosenFields>({});
  // The task's own category until another is chosen (the task may arrive after the form).
  const [chosenCategory, setCategory] = useState<string | null>(null);
  // Start and due are checked together: a due date before the start is shown on the due field and not sent.
  const [edited, setEdited] = useState<{ start?: string; due?: string }>({});
  const start = edited.start ?? values.startsOn;
  const due = edited.due ?? values.dueOn;
  /** The description as typed (null: not typed in). */
  const description = useRef<string | null>(null);
  /** Something was typed: choosing a template over it asks first. */
  const typed = useRef(false);

  return {
    values,
    formKey,
    opened,
    shownDescription,
    description,
    selected: (name: keyof ChosenFields) => chosen[name] ?? values[name],
    choose: (name: keyof ChosenFields) => (event: { currentTarget: HTMLSelectElement }) => {
      const value = event.currentTarget.value;
      setChosen((current) => ({ ...current, [name]: value }));
    },
    category: chosenCategory ?? values.categoryName,
    setCategory,
    dueBeforeStart: Boolean(start && due && due < start),
    editStart: (value: string) => setEdited({ ...edited, start: value }),
    editDue: (value: string) => setEdited({ ...edited, due: value }),
    /** Whether something was typed since the form started. */
    wasTyped: () => typed.current,
    markTyped() {
      typed.current = true;
    },
    typeDescription(markdown: string) {
      if (!descriptionTyped) setDescriptionTyped(true);
      description.current = markdown;
    },
    /** Starts the form again with these values (a restored draft, a template). */
    load(next: TaskFormValues) {
      description.current = next.description;
      typed.current = false;
      setDescriptionTyped(false);
      setChosen({});
      setCategory(null);
      setEdited({});
      setRestored((current) => ({ values: next, version: (current?.version ?? 0) + 1 }));
    },
  };
}
