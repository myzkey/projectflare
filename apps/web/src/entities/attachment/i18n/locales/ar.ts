import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "الوسائط",
  mediaFile: "ملف صورة أو فيديو",
  empty: "لا توجد وسائط بعد.",
  insert: "إدراج",
  attach: "إرفاق صورة أو فيديو",
  dropToComment: "أفلِت للإرفاق بتعليق",
  copyMarkdown: "نسخ Markdown",
  markdownCopied: "تم نسخ Markdown",
} satisfies LocaleTranslation<typeof attachmentJa, "ar">;
