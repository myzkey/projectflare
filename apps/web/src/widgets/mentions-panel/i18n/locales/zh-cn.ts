import type { LocaleTranslation } from "@/shared/i18n";
import type { mentionsPanelJa } from "../ja";

export default {
  title: "与你相关",
  empty: "提及你的内容和分配给你的任务会显示在这里。",
  viewAll: "查看全部",
  unread: "有 {{count}} 条与你相关的新通知",
  noUnread: "没有与你相关的新通知",
} satisfies LocaleTranslation<typeof mentionsPanelJa, "zh-CN">;
