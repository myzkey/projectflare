import { defineNamespace } from "@/shared/i18n";
import { projectReportEn } from "./en";
import { projectReportJa } from "./ja";

export const projectReportNs = defineNamespace(
  "projectReport",
  { ja: projectReportJa, en: projectReportEn },
  import.meta.glob("./locales/*.ts"),
);
