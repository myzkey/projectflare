import type { TranslationOf } from "@/shared/i18n";
import type { filterTasksJa } from "./ja";

export const filterTasksEn = {
  status: "Status",
  assignee: "Assignee",
  assigneeAll: "Anyone",
  assigneeMe: "Me",
  assigneeNone: "Unassigned",
  sort: "Sort",
  sorts: {
    default: "Default",
    due: "Due date",
    priority: "Priority",
    title: "Title",
  },
  group: "Group",
  groupings: {
    status: "Status",
    milestone: "Milestone",
    category: "Category",
    assignee: "Assignee",
    none: "None",
  },
  withCount: "{{label}} ({{count}})",
  search: "Search",
  filter: "Filter",
  reset: "Reset",
  close: "Close",
  showResults: "Show {{count}} tasks",
  current: "{{label}}: {{value}}",
} as const satisfies TranslationOf<typeof filterTasksJa>;
