import type { LocaleTranslation } from "@/shared/i18n";
import type { emojiJa } from "../ja";

export default {
  suggestions: {
    label: "이모지",
    empty: "이모지를 찾을 수 없습니다",
    loading: "이모지를 불러오는 중…",
  },
} satisfies LocaleTranslation<typeof emojiJa, "ko">;
