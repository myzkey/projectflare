import type { TranslationOf } from "@/shared/i18n";
import type { attachmentJa } from "./ja";

export const attachmentEn = {
  title: "Media",
  mediaFile: "Image or video file",
  empty: "No media yet.",
  insert: "Insert",
  attach: "Attach image or video",
  dropToComment: "Drop to attach to a comment",
  copyMarkdown: "Copy Markdown",
  markdownCopied: "Copied the Markdown",
} as const satisfies TranslationOf<typeof attachmentJa>;
