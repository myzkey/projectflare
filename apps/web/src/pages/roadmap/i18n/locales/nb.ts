import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "Veikart",
  expandAll: "Utvid alle",
  collapseAll: "Skjul alle",
  projectCount: "{{count}} prosjekter",
  projectCount_one: "{{count}} prosjekt",
  noProjects: "Ingen prosjekter å vise.",
  truncated: "Noen oppgaver vises ikke fordi det er for mange.",
  unscheduled: "Ingen datoer",
  archivedCount: "{{count}} arkivert",
  archivedCount_one: "{{count}} arkivert",
  columns: {
    project: "Prosjekt",
    state: "Status",
    progress: "Fremdrift",
  },
  state: {
    done: "Ferdig",
    late: "Forsinket",
    atRisk: "I faresonen",
    notStarted: "Ikke startet",
    onTrack: "I rute",
  },
  legend: {
    label: "Tegnforklaring",
    progress: "Fremdrift",
    milestone: "Milepæl",
  },
} satisfies LocaleTranslation<typeof roadmapJa, "nb">;
