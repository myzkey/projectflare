import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "สื่อ",
  mediaFile: "ไฟล์รูปภาพหรือวิดีโอ",
  empty: "ยังไม่มีสื่อ",
  insert: "แทรก",
  attach: "แนบรูปภาพหรือวิดีโอ",
  dropToComment: "วางเพื่อแนบกับความคิดเห็น",
  copyMarkdown: "คัดลอก Markdown",
  markdownCopied: "คัดลอก Markdown แล้ว",
} satisfies LocaleTranslation<typeof attachmentJa, "th">;
