import { defineNamespace } from "@/shared/i18n";
import { manageCategoriesEn } from "./en";
import { manageCategoriesJa } from "./ja";

export const manageCategoriesNs = defineNamespace(
  "manageCategories",
  { ja: manageCategoriesJa, en: manageCategoriesEn },
  import.meta.glob("./locales/*.ts"),
);
