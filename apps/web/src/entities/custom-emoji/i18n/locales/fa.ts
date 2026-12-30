import type { LocaleTranslation } from "@/shared/i18n";
import type { emojiJa } from "../ja";

export default {
  suggestions: {
    label: "ایموجی‌ها",
    empty: "ایموجی‌ای پیدا نشد",
    loading: "در حال بارگذاری ایموجی‌ها…",
  },
} satisfies LocaleTranslation<typeof emojiJa, "fa">;
