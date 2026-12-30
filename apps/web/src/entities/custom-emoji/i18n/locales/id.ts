import type { LocaleTranslation } from "@/shared/i18n";
import type { emojiJa } from "../ja";

export default {
  suggestions: {
    label: "Emoji",
    empty: "Emoji tidak ditemukan",
    loading: "Memuat emoji…",
  },
} satisfies LocaleTranslation<typeof emojiJa, "id">;
