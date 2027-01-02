import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "Multimedia",
  mediaFile: "Plik obrazu lub wideo",
  empty: "Brak multimediów.",
  insert: "Wstaw",
  attach: "Załącz obraz lub wideo",
  dropToComment: "Upuść, aby załączyć do komentarza",
  copyMarkdown: "Kopiuj Markdown",
  markdownCopied: "Skopiowano Markdown",
} satisfies LocaleTranslation<typeof attachmentJa, "pl">;
