import type { TranslationOf } from "@/shared/i18n";
import type { editTaskJa } from "./ja";

export const editTaskEn = {
  newTask: "New task",
  editTask: "Edit task",
  create: "Add task",
  taskTitle: "Task title",
  dueBeforeStart: "The due date must be on or after the start date.",
  copySuffix: " (copy)",
  draftFound: "You have unsaved input from {{date}}.",
  draftFoundConflict: "You have unsaved input from {{date}}. The task has been changed by someone else since.",
  restoreDraft: "Restore input",
  discardDraft: "Discard",
  template: "Template",
  noTemplate: "None",
  replaceWithTemplate: "Replace what you have typed with the template's values?",
  replace: "Replace",
} as const satisfies TranslationOf<typeof editTaskJa>;
