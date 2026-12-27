import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: "Sélectionner « {{title}} »",
  selectAll: "Sélectionner toutes les tâches affichées",
  bar: "Modifier les tâches sélectionnées",
  selected: "{{count}} sélectionnées",
  selected_one: "{{count}} sélectionnée",
  selected_many: "{{count}} sélectionnées",
  clear: "Effacer la sélection",
  status: "Statut",
  priority: "Priorité",
  assignee: "Responsable",
  due: "Date d’échéance",
  choose: "Modifier…",
  updated: "{{count}} tâches mises à jour",
  updated_one: "{{count}} tâche mise à jour",
  updated_many: "{{count}} tâches mises à jour",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "fr">;
