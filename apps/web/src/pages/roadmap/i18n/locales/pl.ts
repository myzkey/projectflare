import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "Harmonogram",
  expandAll: "Rozwiń wszystkie",
  collapseAll: "Zwiń wszystkie",
  projectCount: "Projekty: {{count}}",
  projectCount_one: "Projekty: {{count}}",
  projectCount_few: "Projekty: {{count}}",
  projectCount_many: "Projekty: {{count}}",
  noProjects: "Brak projektów do wyświetlenia.",
  truncated: "Niektóre zadania nie są wyświetlane, ponieważ jest ich zbyt wiele.",
  unscheduled: "Bez dat",
  archivedCount: "{{count}} zarchiwizowanego",
  archivedCount_one: "{{count}} zarchiwizowane",
  archivedCount_few: "{{count}} zarchiwizowane",
  archivedCount_many: "{{count}} zarchiwizowanych",
  columns: {
    project: "Projekt",
    state: "Stan",
    progress: "Postęp",
  },
  state: {
    done: "Gotowe",
    late: "Opóźniony",
    atRisk: "Zagrożony",
    notStarted: "Nierozpoczęty",
    onTrack: "Zgodnie z planem",
  },
  legend: {
    label: "Legenda",
    progress: "Postęp",
    milestone: "Kamień milowy",
  },
} satisfies LocaleTranslation<typeof roadmapJa, "pl">;
