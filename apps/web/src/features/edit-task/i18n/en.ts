import type { TranslationOf } from "@/shared/i18n";
import type { editTaskJa } from "./ja";

export const editTaskEn = {
  newTask: "New task",
  editTask: "Edit task",
  create: "Add task",
  taskTitle: "Task title",
} as const satisfies TranslationOf<typeof editTaskJa>;
