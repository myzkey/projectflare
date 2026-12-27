import type { LocaleTranslation } from "@/shared/i18n";
import type { overviewJa } from "../ja";

export default {
  overdue: "Atzeratuta",
  daysLeft: "{{date}} · {{count}} egun falta dira",
  daysLeft_one: "{{date}} · egun bat falta da",
  dueToday: "{{date}} · gaur",
  milestones: "Mugarriak",
  openMilestoneTasks: "Erakutsi bere zereginak",
  toGantt: "Gantt",
  byStatus: "Egoeraren arabera",
  byMember: "Kidearen arabera",
  member: "Kidea",
  openTasks: "Irekiak",
  share: "Irekien zatia",
  unassigned: "Esleitu gabe",
  noTasks: "Ez dago zereginik oraindik.",
  about: "Proiektu honi buruz",
  period: "Datak",
  members: "Kideak",
  noDescription: "Ez dago deskribapenik oraindik.",
  dueSoon: "Atzeratutako eta laster epemuga duten zereginak",
  emptyDueSoon: "Ez dago ezer atzeratuta edo epemuga gertu duenik.",
  flowMetrics: "Fluxu-metrikak",
  noMilestones: "Ez dago mugarririk oraindik.",
  noMilestonesHint:
    "Bihurtu argitalpenak eta beste une garrantzitsu batzuk mugarri, hemen zenbat aurreratu diren ikusteko.",
  setMilestones: "Ezarri mugarriak",
  editLayout: "Editatu diseinua",
  arrangeHelp:
    "Arrastatu txartelak edo erabili geziak berrantolatzeko, eta begia bat ezkutatzeko. Diseinua zurea bakarrik da, eta proiektu guztietan aplikatzen da.",
  resetLayout: "Berrezarri",
  doneEditing: "Eginda",
  moveUp: "Eraman gora",
  moveDown: "Eraman behera",
  hide: "Ezkutatu",
  show: "Erakutsi",
} satisfies LocaleTranslation<typeof overviewJa, "eu">;
