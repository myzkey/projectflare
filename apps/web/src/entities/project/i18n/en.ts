import type { TranslationOf } from "@/shared/i18n";
import type { projectJa } from "./ja";

export const projectEn = {
  title: "Projects",
  count: "{{count}} projects",
  progress: "Progress",
  taskSummary: "{{done}}/{{total}} done",
  openTasks: "{{count}} open",
  overdueTasks: "{{count}} overdue",
  noPeriod: "No schedule",
  current: "Current",
  status: {
    active: "Active",
    paused: "Paused",
    archived: "Archived",
    completed: "Completed",
  },
  fallbackDescription: "Tasks, notes, webhooks, and delivery signals in one Worker.",
  "new": "New project",
  name: "New project name",
  description: "Short description",
  create: "Add project",
  count_one: "{{count}} project",
} as const satisfies TranslationOf<typeof projectJa>;
