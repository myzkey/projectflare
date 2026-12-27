import { defineNamespace } from "@/shared/i18n";
import { taskStatusesEn } from "./en";
import { taskStatusesJa } from "./ja";

export const taskStatusesNs = defineNamespace(
  "taskStatuses",
  {
    ja: taskStatusesJa,
    en: taskStatusesEn,
  },
  import.meta.glob("./locales/*.ts"),
);
