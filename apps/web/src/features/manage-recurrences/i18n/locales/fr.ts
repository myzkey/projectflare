import type { LocaleTranslation } from "@/shared/i18n";
import type { manageRecurrencesJa } from "../ja";

export default {
  errors: {
    recurrence_limit_reached: "Ce projet a déjà le nombre maximal de tâches récurrentes. Supprimez-en une d’abord.",
  },
} satisfies LocaleTranslation<typeof manageRecurrencesJa, "fr">;
