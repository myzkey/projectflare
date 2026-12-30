import type { TranslationOf } from "@/shared/i18n";
import type { emojiJa } from "./ja";

export const emojiEn = {
  suggestions: {
    label: "Emoji",
    empty: "No emoji found",
    loading: "Loading emoji…",
  },
} as const satisfies TranslationOf<typeof emojiJa>;
