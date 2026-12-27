import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  title: "评论",
  count: "{{count}} 条评论",
  empty: "暂无评论。",
  showMore: "显示更多评论",
  expand: "阅读全文",
  collapse: "收起",
  write: "写评论",
  send: "发送评论",
  editComment: "编辑评论",
  edited: "已编辑",
} satisfies LocaleTranslation<typeof commentJa, "zh-CN">;
