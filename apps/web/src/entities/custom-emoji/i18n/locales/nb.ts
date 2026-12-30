import type { LocaleTranslation } from "@/shared/i18n";
import type { emojiJa } from "../ja";

export default {
  suggestions: {
    label: "Emojier",
    empty: "Fant ingen emojier",
    loading: "Laster inn emojier…",
  },
} satisfies LocaleTranslation<typeof emojiJa, "nb">;
