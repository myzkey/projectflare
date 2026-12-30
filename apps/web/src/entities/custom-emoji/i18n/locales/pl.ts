import type { LocaleTranslation } from "@/shared/i18n";
import type { emojiJa } from "../ja";

export default {
  suggestions: {
    label: "Emoji",
    empty: "Nie znaleziono emoji",
    loading: "Wczytywanie emoji…",
  },
} satisfies LocaleTranslation<typeof emojiJa, "pl">;
