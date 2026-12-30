import type { LocaleTranslation } from "@/shared/i18n";
import type { emojiJa } from "../ja";

export default {
  suggestions: {
    label: "Emojis",
    empty: "No se encontraron emojis",
    loading: "Cargando emojis…",
  },
} satisfies LocaleTranslation<typeof emojiJa, "es-419">;
