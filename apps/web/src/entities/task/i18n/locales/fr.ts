import type { LocaleTranslation } from "@/shared/i18n";
import type { taskJa } from "../ja";

export default {
  status: {
    todo: "À faire",
    in_progress: "En cours",
    review: "Revue",
    done: "Terminé",
    archived: "Archivé",
  },
  priority: {
    low: "basse",
    medium: "moyenne",
    high: "haute",
    urgent: "urgente",
  },
  filter: {
    open: "Ouvertes",
    review: "Revue",
    done: "Terminées",
    overdue: "En retard",
  },
  tasks: "Tâches",
  count: "{{count}} tâches",
  field: {
    assignee: "Responsable",
    category: "Catégorie",
    milestone: "Jalon",
    parent: "Tâche parente",
    tags: "Étiquettes",
  },
  noDescription: "Aucune description",
  empty: "Aucune tâche",
  noParent: "Aucun parent",
} satisfies LocaleTranslation<typeof taskJa, "fr">;
