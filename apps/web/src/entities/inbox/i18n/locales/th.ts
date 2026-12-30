import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  unread: "ยังไม่ได้อ่าน",
  action: {
    assigned: "{{actor}} มอบหมาย {{task}} ให้คุณ",
    commented: "{{actor}} แสดงความคิดเห็นใน {{task}}",
    mentioned: "{{actor}} กล่าวถึงคุณใน {{task}}",
  },
  someone: "ระบบอัตโนมัติ",
  assignedByAutomation: "ระบบอัตโนมัติ มอบหมาย {{task}} ให้คุณ",
  aTask: "งาน",
  time: {
    justNow: "เมื่อสักครู่",
  },
  markRead: "ทำเครื่องหมายว่าอ่านแล้ว",
  markUnread: "ทำเครื่องหมายว่ายังไม่ได้อ่าน",
  markAllRead: "ทำเครื่องหมายว่าอ่านแล้วทั้งหมด",
} satisfies LocaleTranslation<typeof inboxJa, "th">;
