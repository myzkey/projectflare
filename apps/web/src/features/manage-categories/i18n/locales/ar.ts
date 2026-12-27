import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  errors: {
    category_name_taken: "توجد فئة أخرى بهذا الاسم.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "ar">;
