import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "Harmonogram",
  roadmapDescription: "Daty i kamienie milowe projektów: {{count}}",
  roadmapDescription_one: "Daty i kamienie milowe projektów: {{count}}",
  roadmapDescription_few: "Daty i kamienie milowe projektów: {{count}}",
  roadmapDescription_many: "Daty i kamienie milowe projektów: {{count}}",
  all: "Wszystkie projekty",
  open: "Otwarte: {{count}}",
  behind: "Opóźniony",
  onTrack: "Zgodnie z planem",
  arrange: "Zmień kolejność",
  doneArranging: "Gotowe",
  moveUp: "Przesuń w górę",
  moveDown: "Przesuń w dół",
  resetOrder: "Przywróć domyślną kolejność",
  empty: "Brak projektów.",
} satisfies LocaleTranslation<typeof projectsPageJa, "pl">;
