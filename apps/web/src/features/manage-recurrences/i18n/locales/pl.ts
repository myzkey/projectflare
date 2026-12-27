import type { LocaleTranslation } from "@/shared/i18n";
import type { manageRecurrencesJa } from "../ja";

export default {
  errors: {
    recurrence_limit_reached: "Ten projekt ma już maksymalną liczbę zadań cyklicznych. Najpierw usuń jedno.",
  },
} satisfies LocaleTranslation<typeof manageRecurrencesJa, "pl">;
