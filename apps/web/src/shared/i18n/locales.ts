/** The languages the app is translated into. ja is the source of truth for every translation. */
export const supportedLocales = [
  "ar",
  "de",
  "en",
  "es-419",
  "es-ES",
  "eu",
  "fa",
  "fr",
  "id",
  "ja",
  "ko",
  "nb",
  "pl",
  "pseudo",
  "pt-BR",
  "th",
  "zh-CN",
  "zh-TW",
] as const;

export type Locale = (typeof supportedLocales)[number];

/** The languages a person can pick. `pseudo` is for developers: it still works when saved in `localStorage`. */
export const selectableLocales = supportedLocales.filter(
  (locale): locale is Exclude<Locale, "pseudo"> => locale !== "pseudo",
);

/** The locales translated by hand besides ja and en, each in its slices' `i18n/locales/<locale>.ts`. */
export type TranslatedLocale = Exclude<Locale, "ja" | "en" | "pseudo">;

/**
 * Languages with every key translated: `test/i18n-resources.test.ts` fails when one of them misses a key.
 * A translator adds their language here when it is done (docs/architecture.md, "Translations").
 */
export const completeLocales: readonly Exclude<Locale, "pseudo">[] = [
  "ar",
  "de",
  "en",
  "es-419",
  "es-ES",
  "eu",
  "fa",
  "fr",
  "id",
  "ja",
  "ko",
  "nb",
  "pl",
  "pt-BR",
  "th",
  "zh-CN",
  "zh-TW",
];

/**
 * The plural forms each language has (`Intl.PluralRules`' categories, which i18next uses): a key used with
 * `{{count}}` may have one translation per form, such as `count_few` in Polish. `other` is the key itself.
 */
export const pluralCategories = {
  ar: ["zero", "one", "two", "few", "many", "other"],
  de: ["one", "other"],
  en: ["one", "other"],
  "es-419": ["one", "many", "other"],
  "es-ES": ["one", "many", "other"],
  eu: ["one", "other"],
  fa: ["one", "other"],
  fr: ["one", "many", "other"],
  id: ["other"],
  ja: ["other"],
  ko: ["other"],
  nb: ["one", "other"],
  pl: ["one", "few", "many", "other"],
  pseudo: ["one", "other"],
  "pt-BR": ["one", "many", "other"],
  th: ["other"],
  "zh-CN": ["other"],
  "zh-TW": ["other"],
} as const satisfies Record<Locale, readonly Intl.LDMLPluralRule[]>;

export const localeNames: Record<Locale, string> = {
  ar: "العربية",
  de: "Deutsch",
  en: "English",
  "es-419": "Español (LatAm)",
  "es-ES": "Español (España)",
  eu: "Euskara",
  fa: "فارسی",
  fr: "Français",
  id: "Bahasa Indonesia",
  ja: "日本語",
  ko: "한국어",
  nb: "Norsk bokmål",
  pl: "Polski",
  pseudo: "Pseudo",
  "pt-BR": "Português (Brasil)",
  th: "ไทย",
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
};

export const localeDirections: Record<Locale, "ltr" | "rtl"> = {
  ar: "rtl",
  de: "ltr",
  en: "ltr",
  "es-419": "ltr",
  "es-ES": "ltr",
  eu: "ltr",
  fa: "rtl",
  fr: "ltr",
  id: "ltr",
  ja: "ltr",
  ko: "ltr",
  nb: "ltr",
  pl: "ltr",
  pseudo: "ltr",
  "pt-BR": "ltr",
  th: "ltr",
  "zh-CN": "ltr",
  "zh-TW": "ltr",
};

const storageKey = "projectflare.locale";

/** The saved choice, else the browser's language, else English. */
export function detectInitialLocale(): Locale {
  const stored = globalThis.localStorage?.getItem(storageKey);
  if (isLocale(stored)) return stored;

  const language = globalThis.navigator?.language || "en";
  return matchLocale(language);
}

function matchLocale(language: string): Locale {
  const normalized = language.toLowerCase();
  const exact = supportedLocales.find((locale) => locale.toLowerCase() === normalized);
  if (exact) return exact;
  if (normalized.startsWith("es-")) return normalized === "es-es" ? "es-ES" : "es-419";
  if (normalized.startsWith("pt-")) return "pt-BR";
  const base = supportedLocales.find((locale) => locale.toLowerCase().split("-")[0] === normalized.split("-")[0]);
  return base ?? "en";
}

export function isLocale(value: string | null | undefined): value is Locale {
  return supportedLocales.includes(value as Locale);
}

export function saveLocale(locale: Locale) {
  globalThis.localStorage?.setItem(storageKey, locale);
}
