import { defineNamespace } from "@/shared/i18n";
import { importTasksEn } from "./en";
import { importTasksJa } from "./ja";

export const importTasksNs = defineNamespace(
  "importTasks",
  { ja: importTasksJa, en: importTasksEn },
  import.meta.glob("./locales/*.ts"),
);
