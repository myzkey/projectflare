import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  errors: {
    category_name_taken: "Otra categoría tiene este nombre.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "es-419">;
