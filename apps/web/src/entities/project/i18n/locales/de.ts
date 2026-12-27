import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  name: "Projektname",
  description: "Beschreibung",
  create: "Projekt erstellen",
} satisfies LocaleTranslation<typeof projectJa, "de">;
