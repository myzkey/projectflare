import type { LocaleTranslation } from "@/shared/i18n";
import type { emojiJa } from "../ja";

export default {
  suggestions: {
    label: "อีโมจิ",
    empty: "ไม่พบอีโมจิ",
    loading: "กำลังโหลดอีโมจิ…",
  },
} satisfies LocaleTranslation<typeof emojiJa, "th">;
