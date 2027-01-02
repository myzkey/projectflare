import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "رسانه",
  mediaFile: "فایل تصویر یا ویدیو",
  empty: "هنوز رسانه‌ای نیست.",
  insert: "درج",
  attach: "پیوست تصویر یا ویدیو",
  dropToComment: "رها کنید تا به دیدگاه پیوست شود",
  copyMarkdown: "کپی Markdown",
  markdownCopied: "Markdown کپی شد",
} satisfies LocaleTranslation<typeof attachmentJa, "fa">;
