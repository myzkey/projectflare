import type { LocaleTranslation } from "@/shared/i18n";
import type { mentionsPanelJa } from "../ja";

export default {
  title: "與你相關",
  empty: "提及你的內容和指派給你的任務會顯示在這裡。",
  viewAll: "檢視全部",
  unread: "有 {{count}} 則與你相關的新通知",
  noUnread: "沒有與你相關的新通知",
} satisfies LocaleTranslation<typeof mentionsPanelJa, "zh-TW">;
