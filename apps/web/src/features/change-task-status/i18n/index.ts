import { defineNamespace } from "@/shared/i18n";
import { changeTaskStatusEn } from "./en";
import { changeTaskStatusJa } from "./ja";

export const changeTaskStatusNs = defineNamespace("changeTaskStatus", {
  ja: changeTaskStatusJa,
  en: changeTaskStatusEn,
});
