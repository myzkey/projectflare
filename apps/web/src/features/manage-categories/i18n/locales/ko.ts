import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  errors: {
    category_name_taken: "같은 이름의 카테고리가 있습니다.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "ko">;
