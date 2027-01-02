import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "媒体",
  mediaFile: "图片或视频文件",
  empty: "暂无媒体。",
  insert: "插入",
  attach: "附加图片或视频",
  dropToComment: "拖放到此处以附加到评论",
  copyMarkdown: "复制 Markdown",
  markdownCopied: "已复制 Markdown",
} satisfies LocaleTranslation<typeof attachmentJa, "zh-CN">;
