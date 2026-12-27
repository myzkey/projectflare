import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "Roadmap",
  expandAll: "Alle ausklappen",
  collapseAll: "Alle einklappen",
  projectCount: "{{count}} Projekte",
  projectCount_one: "{{count}} Projekt",
  noProjects: "Keine Projekte zum Anzeigen.",
  truncated: "Einige Aufgaben werden nicht angezeigt, da es zu viele sind.",
  unscheduled: "Keine Termine",
  archivedCount: "{{count}} archiviert",
  archivedCount_one: "{{count}} archiviert",
  columns: {
    project: "Projekt",
    state: "Status",
    progress: "Fortschritt",
  },
  state: {
    done: "Erledigt",
    late: "Verspätet",
    atRisk: "Gefährdet",
    notStarted: "Nicht begonnen",
    onTrack: "Im Plan",
  },
  legend: {
    label: "Legende",
    progress: "Fortschritt",
    milestone: "Meilenstein",
  },
} satisfies LocaleTranslation<typeof roadmapJa, "de">;
