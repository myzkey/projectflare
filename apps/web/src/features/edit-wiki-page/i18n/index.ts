import { defineNamespace } from "@/shared/i18n";
import { wikiTemplatesEn } from "./en";
import { wikiTemplatesJa } from "./ja";

export const wikiTemplatesNs = defineNamespace(
  "wikiTemplates",
  { ja: wikiTemplatesJa, en: wikiTemplatesEn },
  import.meta.glob("./locales/*.ts"),
);
