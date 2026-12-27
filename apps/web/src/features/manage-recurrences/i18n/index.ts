import { defineNamespace } from "@/shared/i18n";
import { manageRecurrencesEn } from "./en";
import { manageRecurrencesJa } from "./ja";

export const manageRecurrencesNs = defineNamespace(
  "manageRecurrences",
  { ja: manageRecurrencesJa, en: manageRecurrencesEn },
  import.meta.glob("./locales/*.ts"),
);
