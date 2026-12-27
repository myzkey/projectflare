import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  errors: {
    category_name_taken: "已有同名的分类。",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "zh-CN">;
