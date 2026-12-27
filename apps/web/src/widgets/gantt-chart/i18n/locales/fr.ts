import type { LocaleTranslation } from "@/shared/i18n";
import type { ganttJa } from "../ja";

export default {
  title: "Diagramme de Gantt",
  scale: {
    label: "Échelle",
    day: "Jour",
    week: "Semaine",
    month: "Mois",
  },
  today: "Aujourd’hui",
  fitAll: "Tout afficher",
  fitAllHint: "Passer à l’échelle qui affiche toutes les tâches planifiées",
  showToday: "Aller à aujourd’hui",
  showUndated: "Afficher les tâches non planifiées",
  undated: "Sans dates",
  empty: "Aucune tâche planifiée pour le moment. Définissez une date de début ou d’échéance pour voir une tâche ici.",
  datedCount: "{{dated}} sur {{total}} planifiées",
  dragHint: "Faites glisser une barre pour la déplacer, ou ses bords pour changer la date de début ou d’échéance.",
  dependencies: "Dépendances",
  columns: {
    task: "Tâche",
    start: "Début",
    due: "Échéance",
  },
  legend: "Légende",
  weekend: "Week-end",
  previous: "Dates antérieures",
  next: "Dates ultérieures",
  landscape: "Passez en mode paysage pour voir plus de dates",
} satisfies LocaleTranslation<typeof ganttJa, "fr">;
