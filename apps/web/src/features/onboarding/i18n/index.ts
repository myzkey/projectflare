import { defineNamespace } from "@/shared/i18n";
import { onboardingEn } from "./en";
import { onboardingJa } from "./ja";
import { onboardingOtherLocales } from "./other-locales";

export const onboardingNs = defineNamespace("onboarding", {
  ja: onboardingJa,
  en: onboardingEn,
  ...onboardingOtherLocales,
});
