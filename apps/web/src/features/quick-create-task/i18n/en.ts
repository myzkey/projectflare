import type { TranslationOf } from "@/shared/i18n";
import type { quickCreateTaskJa } from "./ja";

export const quickCreateTaskEn = {
  title: "Quick add",
  taskTitle: "Task title",
  project: "Project",
  details: "Assignee and due date",
  keepOpen: "Add another",
  create: "Add",
  openForm: "Open the full form",
  created: "Created {{key}}",
  noProject: "There is no project you can add tasks to.",
} as const satisfies TranslationOf<typeof quickCreateTaskJa>;
