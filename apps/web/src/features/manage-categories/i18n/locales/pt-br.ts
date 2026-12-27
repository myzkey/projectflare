import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  errors: {
    category_name_taken: "Outra categoria tem este nome.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "pt-BR">;
