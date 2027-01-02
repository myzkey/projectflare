import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "Medien",
  mediaFile: "Bild- oder Videodatei",
  empty: "Noch keine Medien.",
  insert: "Einfügen",
  attach: "Bild oder Video anhängen",
  dropToComment: "Ablegen, um an einen Kommentar anzuhängen",
  copyMarkdown: "Markdown kopieren",
  markdownCopied: "Markdown kopiert",
} satisfies LocaleTranslation<typeof attachmentJa, "de">;
