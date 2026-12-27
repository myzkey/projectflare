import { defineNamespace } from "@/shared/i18n";
import { onboardingPageEn } from "./en";
import { onboardingPageJa } from "./ja";

export const onboardingPageNs = defineNamespace(
  "onboardingPage",
  {
    ja: onboardingPageJa,
    en: onboardingPageEn,
  },
  import.meta.glob("./locales/*.ts"),
);
