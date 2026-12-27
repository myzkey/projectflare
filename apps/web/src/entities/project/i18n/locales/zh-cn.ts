import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  name: "项目名称",
  description: "描述",
  create: "创建项目",
} satisfies LocaleTranslation<typeof projectJa, "zh-CN">;
