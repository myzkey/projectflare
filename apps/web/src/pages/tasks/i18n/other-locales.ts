import type { OtherLocaleTranslations } from "@/shared/i18n";
import type { taskListJa } from "./ja";

/** Locales besides ja and en: only what they translate; the rest falls back to English. */
export const taskListOtherLocales = {
  "es-419": {
    board: "Tablero",
  },
  "es-ES": {
    board: "Tablero",
  },
  fr: {
    board: "Tableau",
  },
  ko: {
    board: "보드",
  },
  "zh-CN": {
    board: "看板",
  },
  "zh-TW": {
    board: "看板",
  },
} satisfies OtherLocaleTranslations<typeof taskListJa>;
