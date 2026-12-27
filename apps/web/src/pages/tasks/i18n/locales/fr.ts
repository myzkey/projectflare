import type { LocaleTranslation } from "@/shared/i18n";
import type { taskListJa } from "../ja";

export default {
  search: "Rechercher des tâches",
  searchPlaceholder: "Rechercher dans ce projet",
  noMatches: "Aucune tâche ne correspond.",
  notSet: "Non défini",
  unassigned: "Non assignée",
  previousMonth: "Mois précédent",
  nextMonth: "Mois suivant",
  previousWeek: "Semaine précédente",
  nextWeek: "Semaine suivante",
  today: "Aujourd’hui",
  calendarRange: "Période",
  month: "Mois",
  week: "Semaine",
  moreTasks: "{{count}} de plus",
  openDay: "Lister les tâches du {{date}} ({{count}})",
  noTasksOnDay: "Aucune tâche ce jour-là.",
  noTasksThisMonth: "Aucune tâche n’arrive à échéance ni ne commence ce mois-ci.",
  noTasksThisWeek: "Aucune tâche n’arrive à échéance ni ne commence cette semaine.",
  undatedHidden: "{{count}} tâches sans date d’échéance ni date de début ne sont pas affichées.",
  undatedHidden_one: "{{count}} tâche sans date d’échéance ni date de début n’est pas affichée.",
  undatedHidden_many: "{{count}} tâches sans date d’échéance ni date de début ne sont pas affichées.",
} satisfies LocaleTranslation<typeof taskListJa, "fr">;
