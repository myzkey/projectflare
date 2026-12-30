import type { LocaleTranslation } from "@/shared/i18n";
import type { emojiJa } from "../ja";

export default {
  suggestions: {
    label: "表情符號",
    empty: "找不到表情符號",
    loading: "正在載入表情符號…",
  },
} satisfies LocaleTranslation<typeof emojiJa, "zh-TW">;
