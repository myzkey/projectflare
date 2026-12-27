import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "Ibilbide-orria",
  expandAll: "Zabaldu denak",
  collapseAll: "Tolestu denak",
  projectCount: "{{count}} proiektu",
  projectCount_one: "Proiektu bat",
  noProjects: "Ez dago erakusteko proiekturik.",
  truncated: "Zeregin batzuk ez dira erakusten, gehiegi daudelako.",
  unscheduled: "Datarik gabe",
  archivedCount: "{{count}} artxibatuta",
  archivedCount_one: "{{count}} artxibatuta",
  columns: {
    project: "Proiektua",
    state: "Egoera",
    progress: "Aurrerapena",
  },
  state: {
    done: "Eginda",
    late: "Berandu",
    atRisk: "Arriskuan",
    notStarted: "Hasi gabe",
    onTrack: "Bidean",
  },
  legend: {
    label: "Legenda",
    progress: "Aurrerapena",
    milestone: "Mugarria",
  },
} satisfies LocaleTranslation<typeof roadmapJa, "eu">;
