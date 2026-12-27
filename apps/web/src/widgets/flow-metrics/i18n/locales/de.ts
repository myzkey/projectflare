import type { LocaleTranslation } from "@/shared/i18n";
import type { flowMetricsJa } from "../ja";

export default {
  title: "Flow-Metriken",
  period: "Zeitraum",
  lastDays: "{{count}} Tage",
  lastDays_one: "{{count}} Tag",
  completed: "Erledigt",
  completedHint: "Im Zeitraum erledigte Aufgaben",
  leadTime: "Median der Durchlaufzeit",
  leadTimeHint: "Von der Erstellung bis erledigt",
  cycleTime: "Median der Bearbeitungszeit",
  cycleTimeHint: "Vom Beginn bis erledigt",
  rework: "Nacharbeit",
  reworkHint: "Wie oft nach Erledigung wieder geöffnet",
  timeInStatus: "Zeit in jedem Status (gesamt)",
  throughput: "Erledigt pro Tag",
  throughputDay: "{{date}}: {{count}} erledigt",
  noValue: "—",
  unknownStatus: "Gelöschter Status",
  empty:
    "Keine Aufgabenaktivität in diesem Zeitraum. Die Metriken stammen aus dem Verlauf der Statusänderungen (Änderungen vor Beginn der Verlaufsaufzeichnung sind nicht enthalten).",
  loading: "Wird berechnet…",
  duration: {
    minutes: "{{value}} Min.",
    hours: "{{value}} Std.",
    days: "{{value}} Tage",
  },
} satisfies LocaleTranslation<typeof flowMetricsJa, "de">;
