import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "阅读全文",
  collapse: "收起",
  write: "写评论",
  send: "发送评论",
  editComment: "编辑评论",
  edited: "已编辑",
  reactions: "表情回应",
  addReaction: "添加表情回应",
  searchEmoji: "搜索表情",
  emojiLoading: "正在加载表情…",
  noEmojiFound: "未找到表情",
  emojiSearchFailed: "无法加载表情",
  reactedBy: "{{names}} 用 {{emoji}} 回应",
  you: "你",
  reaction: {
    "+1": "赞",
    "-1": "踩",
    laugh: "笑",
    hooray: "欢呼",
    confused: "困惑",
    heart: "爱心",
    rocket: "火箭",
    eyes: "眼睛",
  },
} satisfies LocaleTranslation<typeof commentJa, "zh-CN">;
