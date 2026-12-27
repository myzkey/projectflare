import type { OtherLocaleTranslations } from "@/shared/i18n";
import type { manageCategoriesJa } from "./ja";

/** Locales besides ja and en: only what they translate; the rest falls back to English (errors: as in common's apiErrors). */
export const manageCategoriesOtherLocales = {
  ar: {
    errors: {
      category_name_taken: "توجد فئة أخرى بهذا الاسم.",
    },
  },
  de: {
    errors: {
      category_name_taken: "Eine andere Kategorie hat diesen Namen.",
    },
  },
  "es-419": {
    errors: {
      category_name_taken: "Otra categoría tiene este nombre.",
    },
  },
  "es-ES": {
    errors: {
      category_name_taken: "Otra categoría tiene este nombre.",
    },
  },
  eu: {
    errors: {
      category_name_taken: "Beste kategoria batek du izen hau.",
    },
  },
  fa: {
    errors: {
      category_name_taken: "دسته‌بندی دیگری با این نام وجود دارد.",
    },
  },
  fr: {
    errors: {
      category_name_taken: "Une autre catégorie porte ce nom.",
    },
  },
  id: {
    errors: {
      category_name_taken: "Kategori lain sudah memakai nama ini.",
    },
  },
  ko: {
    errors: {
      category_name_taken: "같은 이름의 카테고리가 있습니다.",
    },
  },
  nb: {
    errors: {
      category_name_taken: "En annen kategori har dette navnet.",
    },
  },
  pl: {
    errors: {
      category_name_taken: "Inna kategoria ma tę nazwę.",
    },
  },
  "pt-BR": {
    errors: {
      category_name_taken: "Outra categoria tem este nome.",
    },
  },
  th: {
    errors: {
      category_name_taken: "มีหมวดหมู่อื่นใช้ชื่อนี้แล้ว",
    },
  },
  "zh-CN": {
    errors: {
      category_name_taken: "已有同名的分类。",
    },
  },
  "zh-TW": {
    errors: {
      category_name_taken: "已有同名的分類。",
    },
  },
} as const satisfies OtherLocaleTranslations<typeof manageCategoriesJa>;
