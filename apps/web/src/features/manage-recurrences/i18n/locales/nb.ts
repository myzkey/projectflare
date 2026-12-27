import type { LocaleTranslation } from "@/shared/i18n";
import type { manageRecurrencesJa } from "../ja";

export default {
  errors: {
    recurrence_limit_reached:
      "Dette prosjektet har allerede så mange gjentakende oppgaver som det kan ha. Slett én først.",
  },
} satisfies LocaleTranslation<typeof manageRecurrencesJa, "nb">;
