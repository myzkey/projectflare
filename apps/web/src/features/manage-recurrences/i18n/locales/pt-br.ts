import type { LocaleTranslation } from "@/shared/i18n";
import type { manageRecurrencesJa } from "../ja";

export default {
  errors: {
    recurrence_limit_reached: "Este projeto já tem o número máximo de tarefas recorrentes. Exclua uma primeiro.",
  },
} satisfies LocaleTranslation<typeof manageRecurrencesJa, "pt-BR">;
