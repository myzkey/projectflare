import { defineNamespace } from "@/shared/i18n";
import { manageSystemUpdateEn } from "./en";
import { manageSystemUpdateJa } from "./ja";

export const manageSystemUpdateNs = defineNamespace(
  "manageSystemUpdate",
  {
    ja: manageSystemUpdateJa,
    en: manageSystemUpdateEn,
  },
  import.meta.glob("./locales/*.ts"),
);
