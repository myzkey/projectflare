import type { LocaleTranslation } from "@/shared/i18n";
import type { overviewJa } from "../ja";

export default {
  overdue: "Überfällig",
  daysLeft: "{{date}} · noch {{count}} Tage",
  daysLeft_one: "{{date}} · noch {{count}} Tag",
  dueToday: "{{date}} · heute",
  milestones: "Meilensteine",
  openMilestoneTasks: "Aufgaben anzeigen",
  toGantt: "Gantt",
  byStatus: "Nach Status",
  byMember: "Nach Mitglied",
  member: "Mitglied",
  openTasks: "Offen",
  share: "Anteil an offenen",
  unassigned: "Nicht zugewiesen",
  noTasks: "Noch keine Aufgaben.",
  about: "Über dieses Projekt",
  period: "Zeitraum",
  members: "Mitglieder",
  noDescription: "Noch keine Beschreibung.",
  dueSoon: "Überfällige und bald fällige Aufgaben",
  emptyDueSoon: "Nichts überfällig oder bald fällig.",
  flowMetrics: "Flow-Metriken",
  noMilestones: "Noch keine Meilensteine.",
  noMilestonesHint:
    "Legen Sie Meilensteine für Releases und andere wichtige Termine an, um hier den Fortschritt zu verfolgen.",
  setMilestones: "Meilensteine festlegen",
  editLayout: "Layout bearbeiten",
  arrangeHelp:
    "Ziehen Sie die Karten oder verwenden Sie die Pfeile, um sie neu anzuordnen, und das Auge, um eine auszublenden. Das Layout gilt nur für Sie und in jedem Projekt.",
  resetLayout: "Zurücksetzen",
  doneEditing: "Fertig",
  moveUp: "Nach oben",
  moveDown: "Nach unten",
  hide: "Ausblenden",
  show: "Anzeigen",
} satisfies LocaleTranslation<typeof overviewJa, "de">;
