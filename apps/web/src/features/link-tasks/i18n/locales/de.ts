import type { LocaleTranslation } from "@/shared/i18n";
import type { linkTasksJa } from "../ja";

export default {
  title: "Abhängigkeiten",
  count: "{{count}} Abhängigkeiten",
  count_one: "{{count}} Abhängigkeit",
  hint: "Die zweite Aufgabe beginnt, nachdem die erste erledigt ist.",
  empty: "Noch keine Abhängigkeiten.",
  submit: "Aufgaben verknüpfen",
  predecessor: "Zuerst erledigen",
  successor: "Danach beginnen",
  sameTask: "Wählen Sie zwei verschiedene Aufgaben.",
} satisfies LocaleTranslation<typeof linkTasksJa, "de">;
