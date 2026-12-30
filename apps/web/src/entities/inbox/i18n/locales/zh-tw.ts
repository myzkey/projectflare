import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  unread: "未讀",
  action: {
    assigned: "{{actor}} 將 {{task}} 指派給你",
    commented: "{{actor}} 在 {{task}} 留言",
    mentioned: "{{actor}} 在 {{task}} 中提及你",
  },
  someone: "自動化",
  assignedByAutomation: "自動化 將 {{task}} 指派給你",
  aTask: "任務",
  time: {
    justNow: "剛剛",
  },
  markRead: "標示為已讀",
  markUnread: "標示為未讀",
  markAllRead: "全部標示為已讀",
} satisfies LocaleTranslation<typeof inboxJa, "zh-TW">;
