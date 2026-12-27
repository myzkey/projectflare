import type { LocaleTranslation } from "@/shared/i18n";
import type { flowMetricsJa } from "../ja";

export default {
  title: "Métricas de flujo",
  period: "Periodo",
  lastDays: "{{count}} días",
  lastDays_one: "{{count}} día",
  lastDays_many: "{{count}} días",
  completed: "Completadas",
  completedHint: "Tareas terminadas en el periodo",
  leadTime: "Lead time mediano",
  leadTimeHint: "De la creación a completada",
  cycleTime: "Cycle time mediano",
  cycleTimeHint: "Del inicio a completada",
  rework: "Retrabajo",
  reworkHint: "Veces reabiertas después de completarse",
  timeInStatus: "Tiempo en cada estado (total)",
  throughput: "Completadas por día",
  throughputDay: "{{date}}: {{count}} completadas",
  throughputDay_one: "{{date}}: {{count}} completada",
  noValue: "—",
  unknownStatus: "Estado eliminado",
  empty:
    "No ha habido actividad de tareas en este periodo. Las métricas se calculan a partir del historial de cambios de estado (no incluyen los cambios anteriores al inicio del registro del historial).",
  loading: "Calculando…",
  duration: {
    minutes: "{{value}} min",
    hours: "{{value}} h",
    days: "{{value}} días",
  },
} satisfies LocaleTranslation<typeof flowMetricsJa, "es-ES">;
