import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  errors: {
    category_name_taken: "มีหมวดหมู่อื่นใช้ชื่อนี้แล้ว",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "th">;
