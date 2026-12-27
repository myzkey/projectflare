import type { LocaleTranslation } from "@/shared/i18n";
import type { linkTasksJa } from "../ja";

export default {
  title: "Dépendances",
  count: "{{count}} dépendances",
  count_one: "{{count}} dépendance",
  count_many: "{{count}} dépendances",
  hint: "La seconde tâche commence une fois la première terminée.",
  empty: "Aucune dépendance pour le moment.",
  submit: "Lier les tâches",
  predecessor: "À terminer d’abord",
  successor: "À commencer ensuite",
  sameTask: "Choisissez deux tâches différentes.",
} satisfies LocaleTranslation<typeof linkTasksJa, "fr">;
