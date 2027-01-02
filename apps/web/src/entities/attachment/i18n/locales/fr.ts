import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "Médias",
  mediaFile: "Fichier image ou vidéo",
  empty: "Aucun média pour le moment.",
  insert: "Insérer",
  attach: "Joindre une image ou une vidéo",
  dropToComment: "Déposez ici pour joindre à un commentaire",
  copyMarkdown: "Copier le Markdown",
  markdownCopied: "Markdown copié",
} satisfies LocaleTranslation<typeof attachmentJa, "fr">;
