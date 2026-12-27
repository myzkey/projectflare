import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  name: "專案名稱",
  description: "描述",
  create: "建立專案",
} satisfies LocaleTranslation<typeof projectJa, "zh-TW">;
