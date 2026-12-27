import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: "Zaznacz „{{title}}”",
  selectAll: "Zaznacz wszystkie widoczne zadania",
  bar: "Zmień zaznaczone zadania",
  selected: "Zaznaczono: {{count}}",
  clear: "Wyczyść zaznaczenie",
  status: "Status",
  priority: "Priorytet",
  assignee: "Osoba odpowiedzialna",
  due: "Termin",
  choose: "Zmień…",
  updated: "Zaktualizowano zadania: {{count}}",
  updated_one: "Zaktualizowano zadania: {{count}}",
  updated_few: "Zaktualizowano zadania: {{count}}",
  updated_many: "Zaktualizowano zadania: {{count}}",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "pl">;
