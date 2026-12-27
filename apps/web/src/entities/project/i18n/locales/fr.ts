import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  name: "Nom du projet",
  description: "Description",
  create: "Créer le projet",
} satisfies LocaleTranslation<typeof projectJa, "fr">;
