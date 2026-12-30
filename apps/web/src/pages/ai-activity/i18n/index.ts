import { defineNamespace } from "@/shared/i18n";
import { aiActivityEn } from "./en";
import { aiActivityJa } from "./ja";

export const aiActivityNs = defineNamespace(
  "aiActivity",
  { ja: aiActivityJa, en: aiActivityEn },
  import.meta.glob("./locales/*.ts"),
);
