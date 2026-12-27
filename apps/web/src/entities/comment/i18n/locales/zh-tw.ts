import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  title: "留言",
  count: "{{count}} 則留言",
  empty: "尚無留言。",
  showMore: "顯示更多留言",
  expand: "閱讀更多",
  collapse: "收合",
  write: "撰寫留言",
  send: "送出留言",
  editComment: "編輯留言",
  edited: "已編輯",
} satisfies LocaleTranslation<typeof commentJa, "zh-TW">;
