import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "Media",
  mediaFile: "File gambar atau video",
  upload: "Unggah media",
  empty: "Belum ada media.",
  insert: "Sisipkan",
  attach: "Lampirkan gambar atau video",
  dropToComment: "Lepaskan untuk melampirkan ke komentar",
  copyMarkdown: "Salin Markdown",
} satisfies LocaleTranslation<typeof attachmentJa, "id">;
