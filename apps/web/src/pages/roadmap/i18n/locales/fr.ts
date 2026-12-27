import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "Feuille de route",
  expandAll: "Tout développer",
  collapseAll: "Tout réduire",
  projectCount: "{{count}} projets",
  projectCount_one: "{{count}} projet",
  projectCount_many: "{{count}} projets",
  noProjects: "Aucun projet à afficher.",
  truncated: "Certaines tâches ne sont pas affichées, car elles sont trop nombreuses.",
  unscheduled: "Sans dates",
  archivedCount: "{{count}} archivées",
  archivedCount_one: "{{count}} archivée",
  archivedCount_many: "{{count}} archivées",
  columns: {
    project: "Projet",
    state: "État",
    progress: "Avancement",
  },
  state: {
    done: "Terminé",
    late: "En retard",
    atRisk: "À risque",
    notStarted: "Pas commencé",
    onTrack: "Dans les temps",
  },
  legend: {
    label: "Légende",
    progress: "Avancement",
    milestone: "Jalon",
  },
} satisfies LocaleTranslation<typeof roadmapJa, "fr">;
