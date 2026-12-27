import type { LocaleTranslation } from "@/shared/i18n";
import type { ganttJa } from "../ja";

export default {
  title: "Gantt-Diagramm",
  scale: {
    label: "Maßstab",
    day: "Tag",
    week: "Woche",
    month: "Monat",
  },
  today: "Heute",
  fitAll: "Alles einpassen",
  fitAllHint: "Zum Maßstab wechseln, der jede terminierte Aufgabe zeigt",
  showToday: "Zu heute",
  showUndated: "Ohne Termine anzeigen",
  undated: "Keine Termine",
  empty:
    "Noch keine terminierten Aufgaben. Legen Sie ein Start- oder Fälligkeitsdatum fest, um eine Aufgabe hier zu sehen.",
  datedCount: "{{dated}} von {{total}} terminiert",
  dragHint:
    "Ziehen Sie einen Balken, um ihn zu verschieben, oder seine Enden, um Start- oder Fälligkeitsdatum zu ändern.",
  dependencies: "Abhängigkeiten",
  columns: {
    task: "Aufgabe",
    start: "Start",
    due: "Fällig",
  },
  legend: "Legende",
  weekend: "Wochenende",
  previous: "Frühere Termine",
  next: "Spätere Termine",
  landscape: "Ins Querformat drehen, um mehr Termine zu sehen",
} satisfies LocaleTranslation<typeof ganttJa, "de">;
