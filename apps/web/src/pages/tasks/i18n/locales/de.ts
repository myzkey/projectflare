import type { LocaleTranslation } from "@/shared/i18n";
import type { taskListJa } from "../ja";

export default {
  search: "Aufgaben suchen",
  searchPlaceholder: "In diesem Projekt suchen",
  noMatches: "Keine passenden Aufgaben.",
  notSet: "Nicht festgelegt",
  unassigned: "Nicht zugewiesen",
  previousMonth: "Vorheriger Monat",
  nextMonth: "Nächster Monat",
  previousWeek: "Vorherige Woche",
  nextWeek: "Nächste Woche",
  today: "Heute",
  calendarRange: "Zeitraum",
  month: "Monat",
  week: "Woche",
  moreTasks: "{{count}} weitere",
  openDay: "Aufgaben vom {{date}} auflisten ({{count}})",
  noTasksOnDay: "Keine Aufgaben an diesem Tag.",
  noTasksThisMonth: "In diesem Monat sind keine Aufgaben fällig oder beginnen.",
  noTasksThisWeek: "In dieser Woche sind keine Aufgaben fällig oder beginnen.",
  undatedHidden: "{{count}} Aufgaben ohne Fälligkeits- und Startdatum werden nicht angezeigt.",
  undatedHidden_one: "{{count}} Aufgabe ohne Fälligkeits- und Startdatum wird nicht angezeigt.",
} satisfies LocaleTranslation<typeof taskListJa, "de">;
