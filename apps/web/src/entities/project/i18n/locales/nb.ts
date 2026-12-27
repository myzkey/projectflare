import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  name: "Prosjektnavn",
  description: "Beskrivelse",
  create: "Opprett prosjekt",
} satisfies LocaleTranslation<typeof projectJa, "nb">;
