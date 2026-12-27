import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxPageJa } from "../ja";

export default {
  tabs: { notifications: "การแจ้งเตือน", announcements: "ประกาศ" },
  list: "การแจ้งเตือน",
  show: "แสดง",
  all: "ทั้งหมด",
  unread: "ยังไม่ได้อ่าน",
  unreadCount: "ยังไม่ได้อ่าน {{count}} รายการ",
  help: 'งานที่มอบหมายให้คุณ ความคิดเห็นในงานของคุณ และการ @กล่าวถึง จะมาที่นี่ หากต้องการกล่าวถึงใครในความคิดเห็น ให้เขียน "@" ตามด้วยชื่อ (หรือส่วนของอีเมลก่อน @)',
  empty: "ยังไม่มีการแจ้งเตือน จะแสดงที่นี่เมื่อมีคนมอบหมายงานให้คุณหรือกล่าวถึงคุณ",
  emptyUnread: "ไม่มีการแจ้งเตือนที่ยังไม่ได้อ่าน",
  showMore: "แสดงเพิ่มเติม",
} satisfies LocaleTranslation<typeof inboxPageJa, "th">;
