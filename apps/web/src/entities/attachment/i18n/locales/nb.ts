import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "Media",
  mediaFile: "Bilde- eller videofil",
  empty: "Ingen media ennå.",
  insert: "Sett inn",
  attach: "Legg ved bilde eller video",
  dropToComment: "Slipp for å legge ved i en kommentar",
  copyMarkdown: "Kopier Markdown",
  markdownCopied: "Markdown er kopiert",
} satisfies LocaleTranslation<typeof attachmentJa, "nb">;
