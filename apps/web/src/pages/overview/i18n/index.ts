import { defineNamespace } from "@/shared/i18n";
import { overviewEn } from "./en";
import { overviewJa } from "./ja";

export const overviewNs = defineNamespace(
  "overview",
  { ja: overviewJa, en: overviewEn },
  import.meta.glob("./locales/*.ts"),
);
