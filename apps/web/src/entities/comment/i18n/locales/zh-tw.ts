import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "閱讀更多",
  collapse: "收合",
  write: "撰寫留言",
  send: "送出留言",
  editComment: "編輯留言",
  edited: "已編輯",
  reactions: "表情回應",
  addReaction: "新增表情回應",
  searchEmoji: "搜尋表情符號",
  emojiLoading: "正在載入表情符號…",
  noEmojiFound: "找不到表情符號",
  emojiSearchFailed: "無法載入表情符號",
  reactedBy: "{{names}} 以 {{emoji}} 回應",
  you: "你",
  reaction: {
    "+1": "讚",
    "-1": "倒讚",
    laugh: "笑",
    hooray: "歡呼",
    confused: "困惑",
    heart: "愛心",
    rocket: "火箭",
    eyes: "眼睛",
  },
} satisfies LocaleTranslation<typeof commentJa, "zh-TW">;
