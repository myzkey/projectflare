import type { LocaleTranslation } from "@/shared/i18n";
import type { flowMetricsJa } from "../ja";

export default {
  title: "Indicateurs de flux",
  period: "Période",
  lastDays: "{{count}} jours",
  lastDays_one: "{{count}} jour",
  lastDays_many: "{{count}} jours",
  completed: "Terminées",
  completedHint: "Tâches terminées pendant la période",
  leadTime: "Délai de livraison médian",
  leadTimeHint: "De la création à la fin",
  cycleTime: "Temps de cycle médian",
  cycleTimeHint: "Du début à la fin",
  rework: "Retouches",
  reworkHint: "Réouvertures après la fin",
  timeInStatus: "Temps passé dans chaque statut (total)",
  throughput: "Terminées par jour",
  throughputDay: "{{date}} : {{count}} terminées",
  throughputDay_one: "{{date}} : {{count}} terminée",
  throughputDay_many: "{{date}} : {{count}} terminées",
  noValue: "—",
  unknownStatus: "Statut supprimé",
  empty:
    "Aucune activité sur les tâches pendant cette période. Les indicateurs proviennent de l’historique des changements de statut (les changements antérieurs à l’enregistrement de l’historique ne sont pas inclus).",
  loading: "Calcul en cours…",
  duration: {
    minutes: "{{value}} min",
    hours: "{{value}} h",
    days: "{{value}} j",
  },
} satisfies LocaleTranslation<typeof flowMetricsJa, "fr">;
