import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "Ibilbide-orria",
  roadmapDescription: "{{count}} proiekturen datak eta mugarriak",
  roadmapDescription_one: "Proiektu baten datak eta mugarriak",
  all: "Proiektu guztiak",
  open: "{{count}} irekita",
  behind: "Atzeratuta",
  onTrack: "Bidean",
  arrange: "Berrantolatu",
  doneArranging: "Eginda",
  moveUp: "Eraman gora",
  moveDown: "Eraman behera",
  resetOrder: "Berrezarri ordena lehenetsia",
  empty: "Ez dago proiekturik oraindik.",
} satisfies LocaleTranslation<typeof projectsPageJa, "eu">;
