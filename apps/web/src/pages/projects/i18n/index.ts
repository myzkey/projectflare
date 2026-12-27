import { defineNamespace } from "@/shared/i18n";
import { projectsPageEn } from "./en";
import { projectsPageJa } from "./ja";

export const projectsPageNs = defineNamespace(
  "projectsPage",
  {
    ja: projectsPageJa,
    en: projectsPageEn,
  },
  import.meta.glob("./locales/*.ts"),
);
