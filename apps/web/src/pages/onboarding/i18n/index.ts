import { defineNamespace } from "@/shared/i18n";
import { onboardingPageEn } from "./en";
import { onboardingPageJa } from "./ja";
import { onboardingPageOtherLocales } from "./other-locales";

export const onboardingPageNs = defineNamespace("onboardingPage", {
  ja: onboardingPageJa,
  en: onboardingPageEn,
  ...onboardingPageOtherLocales,
});
