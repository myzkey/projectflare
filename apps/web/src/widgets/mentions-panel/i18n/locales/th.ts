import type { LocaleTranslation } from "@/shared/i18n";
import type { mentionsPanelJa } from "../ja";

export default {
  title: "สำหรับคุณ",
  empty: "การกล่าวถึงและงานที่มอบหมายให้คุณจะแสดงที่นี่",
  viewAll: "ดูทั้งหมด",
  unread: "มีรายการใหม่สำหรับคุณ {{count}} รายการ",
  noUnread: "ไม่มีรายการใหม่สำหรับคุณ",
} satisfies LocaleTranslation<typeof mentionsPanelJa, "th">;
