import type { LocaleTranslation } from "@/shared/i18n";
import type { linkTasksJa } from "../ja";

export default {
  title: "Mendekotasunak",
  count: "{{count}} mendekotasun",
  count_one: "Mendekotasun {{count}}",
  hint: "Bigarren zeregina lehena amaitu ondoren hasten da.",
  empty: "Ez dago mendekotasunik oraindik.",
  submit: "Lotu zereginak",
  predecessor: "Egin lehenik",
  successor: "Gero hasi",
  sameTask: "Aukeratu bi zeregin desberdin.",
} satisfies LocaleTranslation<typeof linkTasksJa, "eu">;
