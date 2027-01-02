import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "Media",
  mediaFile: "File gambar atau video",
  empty: "Belum ada media.",
  insert: "Sisipkan",
  attach: "Lampirkan gambar atau video",
  dropToComment: "Lepaskan untuk melampirkan ke komentar",
  copyMarkdown: "Salin Markdown",
  markdownCopied: "Markdown disalin",
} satisfies LocaleTranslation<typeof attachmentJa, "id">;
