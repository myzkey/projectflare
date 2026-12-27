import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxPageJa } from "../ja";

export default {
  tabs: { notifications: "通知", announcements: "公告" },
  list: "通知列表",
  show: "显示",
  all: "全部",
  unread: "未读",
  unreadCount: "{{count}} 条未读",
  help: "分配给你的任务、你负责的任务收到的评论以及 @提及都会出现在这里。在评论中输入“@”加上对方的名称（或邮箱地址 @ 之前的部分）即可提及对方。",
  empty: "暂无通知。有人给你分配任务或提及你时，会显示在这里。",
  emptyUnread: "没有未读通知。",
  showMore: "显示更多",
} satisfies LocaleTranslation<typeof inboxPageJa, "zh-CN">;
