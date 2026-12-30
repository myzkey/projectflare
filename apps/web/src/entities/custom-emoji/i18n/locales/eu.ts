import type { LocaleTranslation } from "@/shared/i18n";
import type { emojiJa } from "../ja";

export default {
  suggestions: {
    label: "Emojiak",
    empty: "Ez da emojirik aurkitu",
    loading: "Emojiak kargatzen…",
  },
} satisfies LocaleTranslation<typeof emojiJa, "eu">;
