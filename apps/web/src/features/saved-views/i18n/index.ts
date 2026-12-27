import { defineNamespace } from "@/shared/i18n";
import { savedViewsEn } from "./en";
import { savedViewsJa } from "./ja";

export const savedViewsNs = defineNamespace(
  "savedViews",
  { ja: savedViewsJa, en: savedViewsEn },
  import.meta.glob("./locales/*.ts"),
);
