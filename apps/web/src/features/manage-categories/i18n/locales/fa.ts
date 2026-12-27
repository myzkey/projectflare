import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  errors: {
    category_name_taken: "دسته‌بندی دیگری با این نام وجود دارد.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "fa">;
