import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  unread: "未读",
  action: {
    assigned: "{{actor}} 将 {{task}} 分配给了你",
    commented: "{{actor}} 评论了 {{task}}",
    mentioned: "{{actor}} 在 {{task}} 中提及了你",
  },
  someone: "自动化",
  assignedByAutomation: "自动化 将 {{task}} 分配给了你",
  aTask: "任务",
  time: {
    justNow: "刚刚",
  },
  markRead: "标为已读",
  markUnread: "标为未读",
  markAllRead: "全部标为已读",
} satisfies LocaleTranslation<typeof inboxJa, "zh-CN">;
