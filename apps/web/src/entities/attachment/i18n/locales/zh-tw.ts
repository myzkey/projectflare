import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "媒體",
  mediaFile: "圖片或影片檔案",
  upload: "上傳媒體",
  empty: "尚無媒體。",
  insert: "插入",
  attach: "附加圖片或影片",
  dropToComment: "拖放至此以附加到留言",
  copyMarkdown: "複製 Markdown",
} satisfies LocaleTranslation<typeof attachmentJa, "zh-TW">;
