import type { LocaleTranslation } from "@/shared/i18n";
import type { linkTasksJa } from "../ja";

export default {
  title: "Zależności",
  count: "{{count}} zależności",
  count_one: "{{count}} zależność",
  count_few: "{{count}} zależności",
  count_many: "{{count}} zależności",
  hint: "Drugie zadanie rozpoczyna się po zakończeniu pierwszego.",
  empty: "Brak zależności.",
  submit: "Połącz zadania",
  predecessor: "Najpierw",
  successor: "Potem rozpocznij",
  sameTask: "Wybierz dwa różne zadania.",
} satisfies LocaleTranslation<typeof linkTasksJa, "pl">;
