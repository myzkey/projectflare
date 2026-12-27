import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "Médias",
  mediaFile: "Fichier image ou vidéo",
  upload: "Téléverser un média",
  empty: "Aucun média pour le moment.",
  insert: "Insérer",
  copyMarkdown: "Copier le Markdown",
} satisfies LocaleTranslation<typeof attachmentJa, "fr">;
