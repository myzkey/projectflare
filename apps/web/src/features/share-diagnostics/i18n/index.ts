import { defineNamespace } from "@/shared/i18n";
import { shareDiagnosticsEn } from "./en";
import { shareDiagnosticsJa } from "./ja";

export const shareDiagnosticsNs = defineNamespace(
  "shareDiagnostics",
  {
    ja: shareDiagnosticsJa,
    en: shareDiagnosticsEn,
  },
  import.meta.glob("./locales/*.ts"),
);
