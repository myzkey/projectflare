import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  name: "Nazwa projektu",
  description: "Opis",
  create: "Utwórz projekt",
} satisfies LocaleTranslation<typeof projectJa, "pl">;
