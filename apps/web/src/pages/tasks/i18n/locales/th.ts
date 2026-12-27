import type { LocaleTranslation } from "@/shared/i18n";
import type { taskListJa } from "../ja";

export default {
  search: "ค้นหางาน",
  searchPlaceholder: "ค้นหาในโปรเจกต์นี้",
  noMatches: "ไม่มีงานที่ตรงกัน",
  notSet: "ไม่ได้กำหนด",
  unassigned: "ยังไม่ได้มอบหมาย",
  previousMonth: "เดือนก่อนหน้า",
  nextMonth: "เดือนถัดไป",
  previousWeek: "สัปดาห์ก่อนหน้า",
  nextWeek: "สัปดาห์ถัดไป",
  today: "วันนี้",
  calendarRange: "ช่วง",
  month: "เดือน",
  week: "สัปดาห์",
  moreTasks: "อีก {{count}} งาน",
  openDay: "ดูรายการงานของ {{date}} ({{count}})",
  noTasksOnDay: "ไม่มีงานในวันนี้",
  noTasksThisMonth: "ไม่มีงานที่ครบกำหนดหรือเริ่มในเดือนนี้",
  noTasksThisWeek: "ไม่มีงานที่ครบกำหนดหรือเริ่มในสัปดาห์นี้",
  undatedHidden: "ไม่ได้แสดงงาน {{count}} งานที่ไม่มีทั้งวันครบกำหนดและวันที่เริ่ม",
} satisfies LocaleTranslation<typeof taskListJa, "th">;
