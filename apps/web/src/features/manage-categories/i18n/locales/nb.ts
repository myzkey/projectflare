import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  errors: {
    category_name_taken: "En annen kategori har dette navnet.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "nb">;
