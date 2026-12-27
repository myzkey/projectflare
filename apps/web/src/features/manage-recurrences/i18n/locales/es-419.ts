import type { LocaleTranslation } from "@/shared/i18n";
import type { manageRecurrencesJa } from "../ja";

export default {
  errors: {
    recurrence_limit_reached: "Este proyecto ya tiene el número máximo de tareas recurrentes. Elimina una primero.",
  },
} satisfies LocaleTranslation<typeof manageRecurrencesJa, "es-419">;
