/** Ordinals used with weekday names. Polish and Portuguese agree with the weekday's gender. */
const forms = {
  ar: { masculine: ["الأول", "الثاني", "الثالث", "الرابع", "الأخير"] },
  fa: { masculine: ["اول", "دوم", "سوم", "چهارم", "آخر"] },
  en: { masculine: ["1st", "2nd", "3rd", "4th", "last"] },
  fr: { masculine: ["1er", "2e", "3e", "4e", "dernier"] },
  "pt-BR": {
    masculine: ["1º", "2º", "3º", "4º", "último"],
    feminine: ["1ª", "2ª", "3ª", "4ª", "última"],
  },
  pl: {
    masculine: ["pierwszy", "drugi", "trzeci", "czwarty", "ostatni"],
    feminine: ["pierwsza", "druga", "trzecia", "czwarta", "ostatnia"],
  },
} as const;

export function recurrenceOrdinal(week: number, weekday: number, locale: string): string | undefined {
  const index = week === -1 ? 4 : week - 1;
  if (index < 0 || index > 4) return undefined;
  if (locale === "pt-BR") return forms[locale][weekday < 6 ? "feminine" : "masculine"][index];
  if (locale === "pl") return forms.pl[[3, 6, 7].includes(weekday) ? "feminine" : "masculine"][index];
  if (locale === "en" || locale === "fr" || locale === "ar" || locale === "fa") return forms[locale].masculine[index];
  return undefined;
}
