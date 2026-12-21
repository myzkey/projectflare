import type { TranslationOf } from "@/shared/i18n";
import type { myTasksJa } from "./ja";

export const myTasksEn = {
  title: "My tasks",
  filters: "Tasks to show",
  help: "Tasks of every project you are in, by when they are due.",
  assignee: "Assignee",
  me: "Me",
  anyone: "Anyone",
  status: "Status",
  open: "Open",
  all: "All",
  project: "Project",
  allProjects: "All projects",
  count: "{{count}} tasks",
  empty: "No matching tasks.",
  emptyMine: "No open tasks assigned to you.",
  truncated: "Too many tasks to show at once. Narrow them down by assignee or project.",
  group: {
    overdue: "Overdue",
    today: "Due today",
    week: "Next 7 days",
    later: "Later",
    noDate: "No due date",
    done: "Done",
  },
} as const satisfies TranslationOf<typeof myTasksJa>;
