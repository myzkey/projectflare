import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "Feuille de route",
  roadmapDescription: "Dates et jalons de {{count}} projets",
  roadmapDescription_one: "Dates et jalons de {{count}} projet",
  roadmapDescription_many: "Dates et jalons de {{count}} projets",
  all: "Tous les projets",
  open: "{{count}} ouvertes",
  open_one: "{{count}} ouverte",
  open_many: "{{count}} ouvertes",
  behind: "En retard",
  onTrack: "Dans les temps",
  arrange: "Réordonner",
  doneArranging: "Terminé",
  moveUp: "Monter",
  moveDown: "Descendre",
  resetOrder: "Rétablir l’ordre par défaut",
  empty: "Aucun projet pour le moment.",
} satisfies LocaleTranslation<typeof projectsPageJa, "fr">;
