import type { TranslationOf } from "@/shared/i18n";
import type { taskStatusesJa } from "./ja";

export const taskStatusesEn = {
  title: "Statuses",
  name: "Status name",
  color: "Status color",
  new: "New status",
  done: "Done",
  review: "Review",
  help: "The board's columns and the states of tasks, left to right in this order. Tasks in a status marked done count as done in progress, and are left out of the open filter and of what is overdue. Tasks in a status marked review are what the Review filter shows.",
  drag: "Drag to reorder {{name}}",
  moveUp: "Move {{name}} up",
  moveDown: "Move {{name}} down",
  add: "Add status",
  errors: {
    nameTaken: "Another status has this name. Choose another one.",
    failed: "The status could not be saved. Please try again.",
  },
} as const satisfies TranslationOf<typeof taskStatusesJa>;
