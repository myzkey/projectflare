import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "Veikart",
  roadmapDescription: "Datoer og milepæler for {{count}} prosjekter",
  roadmapDescription_one: "Datoer og milepæler for {{count}} prosjekt",
  all: "Alle prosjekter",
  open: "{{count}} åpne",
  open_one: "{{count}} åpen",
  behind: "På etterskudd",
  onTrack: "I rute",
  arrange: "Endre rekkefølge",
  doneArranging: "Ferdig",
  moveUp: "Flytt opp",
  moveDown: "Flytt ned",
  resetOrder: "Tilbakestill til standard rekkefølge",
  empty: "Ingen prosjekter ennå.",
} satisfies LocaleTranslation<typeof projectsPageJa, "nb">;
