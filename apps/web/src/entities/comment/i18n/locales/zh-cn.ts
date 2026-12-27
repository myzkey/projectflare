import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "阅读全文",
  collapse: "收起",
  write: "写评论",
  send: "发送评论",
  editComment: "编辑评论",
  edited: "已编辑",
} satisfies LocaleTranslation<typeof commentJa, "zh-CN">;
