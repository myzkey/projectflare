import { defineNamespace } from "@/shared/i18n";
import { manageVersionReportEn } from "./en";
import { manageVersionReportJa } from "./ja";

export const manageVersionReportNs = defineNamespace(
  "manageVersionReport",
  {
    ja: manageVersionReportJa,
    en: manageVersionReportEn,
  },
  import.meta.glob("./locales/*.ts"),
);
