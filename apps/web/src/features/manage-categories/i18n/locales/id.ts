import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  errors: {
    category_name_taken: "Kategori lain sudah memakai nama ini.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "id">;
