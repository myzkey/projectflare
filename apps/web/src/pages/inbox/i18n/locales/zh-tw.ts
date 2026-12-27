import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxPageJa } from "../ja";

export default {
  tabs: { notifications: "通知", announcements: "公告" },
  list: "通知清單",
  show: "顯示",
  all: "全部",
  unread: "未讀",
  unreadCount: "{{count}} 則未讀",
  help: "指派給你的任務、你負責的任務收到的留言以及 @提及都會出現在這裡。在留言中輸入「@」加上對方的名稱（或電子郵件地址 @ 之前的部分）即可提及對方。",
  empty: "尚無通知。有人指派任務給你或提及你時，會顯示在這裡。",
  emptyUnread: "沒有未讀通知。",
  showMore: "顯示更多",
} satisfies LocaleTranslation<typeof inboxPageJa, "zh-TW">;
