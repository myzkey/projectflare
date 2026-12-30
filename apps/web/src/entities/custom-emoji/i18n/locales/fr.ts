import type { LocaleTranslation } from "@/shared/i18n";
import type { emojiJa } from "../ja";

export default {
  suggestions: {
    label: "Émojis",
    empty: "Aucun emoji trouvé",
    loading: "Chargement des emojis…",
  },
} satisfies LocaleTranslation<typeof emojiJa, "fr">;
