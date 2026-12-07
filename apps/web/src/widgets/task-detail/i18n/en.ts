import type { TranslationOf } from "@/shared/i18n";
import type { taskDetailJa } from "./ja";

export const taskDetailEn = {
  details: "Details",
  backToTasks: "Back to tasks",
  notFound: "This task was not found in the current project.",
  openPage: "Open page",
  addSubtask: "Add subtask",
  noSubtasks: "No subtasks.",
} as const satisfies TranslationOf<typeof taskDetailJa>;
