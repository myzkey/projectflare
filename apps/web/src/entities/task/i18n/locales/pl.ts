import type { LocaleTranslation } from "@/shared/i18n";
import type { taskJa } from "../ja";

export default {
  status: {
    todo: "Do zrobienia",
    in_progress: "W toku",
    review: "Weryfikacja",
    done: "Gotowe",
    archived: "Zarchiwizowane",
  },
  priority: {
    low: "niski",
    medium: "średni",
    high: "wysoki",
    urgent: "pilny",
  },
  filter: {
    open: "Otwarte",
    review: "Weryfikacja",
    done: "Gotowe",
    overdue: "Po terminie",
  },
  tasks: "Zadania",
  count: "{{count}} zadań",
  field: {
    description: "Opis",
  },
  noDescription: "Brak opisu",
} satisfies LocaleTranslation<typeof taskJa, "pl">;
