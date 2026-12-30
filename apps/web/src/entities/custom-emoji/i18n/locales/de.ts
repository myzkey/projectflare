import type { LocaleTranslation } from "@/shared/i18n";
import type { emojiJa } from "../ja";

export default {
  suggestions: {
    label: "Emojis",
    empty: "Keine Emojis gefunden",
    loading: "Emojis werden geladen…",
  },
} satisfies LocaleTranslation<typeof emojiJa, "de">;
