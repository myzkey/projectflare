import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  errors: {
    category_name_taken: "Eine andere Kategorie hat diesen Namen.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "de">;
