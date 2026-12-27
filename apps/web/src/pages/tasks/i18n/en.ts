import type { TranslationOf } from "@/shared/i18n";
import type { taskListJa } from "./ja";

export const taskListEn = {
  search: "Search tasks",
  searchPlaceholder: "Search this project",
  noMatches: "No tasks match.",
  notSet: "Not set",
  unassigned: "Unassigned",
  previousMonth: "Previous month",
  nextMonth: "Next month",
  previousWeek: "Previous week",
  nextWeek: "Next week",
  today: "Today",
  calendarRange: "Range",
  month: "Month",
  week: "Week",
  moreTasks: "{{count}} more",
  openDay: "List the tasks of {{date}} ({{count}})",
  noTasksOnDay: "No tasks on this day.",
  noTasksThisMonth: "No tasks are due or start this month.",
  noTasksThisWeek: "No tasks are due or start this week.",
  undatedHidden: "{{count}} tasks with neither a due date nor a start date are not shown.",
  undatedHidden_one: "{{count}} task with neither a due date nor a start date is not shown.",
} as const satisfies TranslationOf<typeof taskListJa>;
