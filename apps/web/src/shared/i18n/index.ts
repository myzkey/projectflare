export { type ApiErrorCode, apiErrorKey, commonNs, useErrorText } from "./common";
export { createI18n } from "./create-i18n";
export { defineNamespace, registeredNamespaces } from "./define-namespace";
export {
  completeLocales,
  detectInitialLocale,
  isLocale,
  type Locale,
  localeDirections,
  localeNames,
  pluralCategories,
  selectableLocales,
  supportedLocales,
  type TranslatedLocale,
} from "./locales";
export type {
  InterpolationArgs,
  InterpolationKeys,
  LocaleTranslation,
  Namespace,
  PluralSuffixOf,
  Translate,
  TranslationKey,
  TranslationOf,
} from "./types";
export { useAppTranslation, useLocale } from "./use-app-translation";
