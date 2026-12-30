import type { LocaleTranslation } from "@/shared/i18n";
import type { emojiJa } from "../ja";

export default {
  suggestions: {
    label: "الرموز التعبيرية",
    empty: "لم يُعثر على رموز تعبيرية",
    loading: "جارٍ تحميل الرموز التعبيرية…",
  },
} satisfies LocaleTranslation<typeof emojiJa, "ar">;
