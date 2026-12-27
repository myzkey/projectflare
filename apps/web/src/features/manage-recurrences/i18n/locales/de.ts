import type { LocaleTranslation } from "@/shared/i18n";
import type { manageRecurrencesJa } from "../ja";

export default {
  errors: {
    recurrence_limit_reached:
      "Dieses Projekt hat bereits die maximale Anzahl an wiederkehrenden Aufgaben. Lösche zuerst eine.",
  },
} satisfies LocaleTranslation<typeof manageRecurrencesJa, "de">;
