import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "Roadmap",
  roadmapDescription: "Termine und Meilensteine von {{count}} Projekten",
  roadmapDescription_one: "Termine und Meilensteine von {{count}} Projekt",
  all: "Alle Projekte",
  open: "{{count}} offen",
  behind: "Im Verzug",
  onTrack: "Im Plan",
  arrange: "Neu anordnen",
  doneArranging: "Fertig",
  moveUp: "Nach oben",
  moveDown: "Nach unten",
  resetOrder: "Auf Standardreihenfolge zurücksetzen",
  empty: "Noch keine Projekte.",
} satisfies LocaleTranslation<typeof projectsPageJa, "de">;
