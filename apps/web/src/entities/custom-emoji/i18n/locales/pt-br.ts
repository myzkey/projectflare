import type { LocaleTranslation } from "@/shared/i18n";
import type { emojiJa } from "../ja";

export default {
  suggestions: {
    label: "Emojis",
    empty: "Nenhum emoji encontrado",
    loading: "Carregando emojis…",
  },
} satisfies LocaleTranslation<typeof emojiJa, "pt-BR">;
