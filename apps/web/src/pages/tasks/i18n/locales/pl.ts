import type { LocaleTranslation } from "@/shared/i18n";
import type { taskListJa } from "../ja";

export default {
  search: "Szukaj zadań",
  searchPlaceholder: "Szukaj w tym projekcie",
  noMatches: "Brak pasujących zadań.",
  notSet: "Nie ustawiono",
  unassigned: "Nieprzypisane",
  previousMonth: "Poprzedni miesiąc",
  nextMonth: "Następny miesiąc",
  previousWeek: "Poprzedni tydzień",
  nextWeek: "Następny tydzień",
  today: "Dziś",
  calendarRange: "Zakres",
  month: "Miesiąc",
  week: "Tydzień",
  moreTasks: "+{{count}} więcej",
  openDay: "Pokaż listę zadań z {{date}} ({{count}})",
  noTasksOnDay: "Brak zadań w tym dniu.",
  noTasksThisMonth: "W tym miesiącu żadne zadanie nie ma terminu ani nie zaczyna się.",
  noTasksThisWeek: "W tym tygodniu żadne zadanie nie ma terminu ani nie zaczyna się.",
  undatedHidden: "Nie pokazano zadań bez terminu i daty rozpoczęcia: {{count}}.",
  undatedHidden_one: "Nie pokazano zadań bez terminu i daty rozpoczęcia: {{count}}.",
  undatedHidden_few: "Nie pokazano zadań bez terminu i daty rozpoczęcia: {{count}}.",
  undatedHidden_many: "Nie pokazano zadań bez terminu i daty rozpoczęcia: {{count}}.",
} satisfies LocaleTranslation<typeof taskListJa, "pl">;
