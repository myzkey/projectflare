import { defineNamespace } from "@/shared/i18n";
import { quickCreateTaskEn } from "./en";
import { quickCreateTaskJa } from "./ja";

export const quickCreateTaskNs = defineNamespace(
  "quickCreateTask",
  {
    ja: quickCreateTaskJa,
    en: quickCreateTaskEn,
  },
  import.meta.glob("./locales/*.ts"),
);
