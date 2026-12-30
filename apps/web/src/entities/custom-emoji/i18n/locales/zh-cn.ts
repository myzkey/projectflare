import type { LocaleTranslation } from "@/shared/i18n";
import type { emojiJa } from "../ja";

export default {
  suggestions: {
    label: "表情",
    empty: "未找到表情",
    loading: "正在加载表情…",
  },
} satisfies LocaleTranslation<typeof emojiJa, "zh-CN">;
