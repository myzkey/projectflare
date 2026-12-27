import { defineNamespace } from "@/shared/i18n";
import { manageTaskTemplatesEn } from "./en";
import { manageTaskTemplatesJa } from "./ja";

export const manageTaskTemplatesNs = defineNamespace(
  "manageTaskTemplates",
  {
    ja: manageTaskTemplatesJa,
    en: manageTaskTemplatesEn,
  },
  import.meta.glob("./locales/*.ts"),
);
