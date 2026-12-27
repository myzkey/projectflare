import type { LocaleTranslation } from "@/shared/i18n";
import type { flowMetricsJa } from "../ja";

export default {
  title: "ตัวชี้วัดการไหลของงาน",
  period: "ช่วงเวลา",
  lastDays: "{{count}} วัน",
  completed: "เสร็จแล้ว",
  completedHint: "งานที่เสร็จในช่วงเวลานี้",
  leadTime: "ค่ามัธยฐานของ lead time",
  leadTimeHint: "ตั้งแต่สร้างจนเสร็จ",
  cycleTime: "ค่ามัธยฐานของ cycle time",
  cycleTimeHint: "ตั้งแต่เริ่มทำจนเสร็จ",
  rework: "งานที่ต้องแก้ซ้ำ",
  reworkHint: "จำนวนครั้งที่เปิดใหม่หลังเสร็จ",
  timeInStatus: "เวลาในแต่ละสถานะ (รวม)",
  throughput: "จำนวนที่เสร็จต่อวัน",
  throughputDay: "{{date}}: เสร็จ {{count}} งาน",
  noValue: "—",
  unknownStatus: "สถานะที่ถูกลบ",
  empty: "ไม่มีความเคลื่อนไหวของงานในช่วงนี้ ตัวชี้วัดคำนวณจากประวัติการเปลี่ยนสถานะ (ไม่รวมการเปลี่ยนแปลงก่อนเริ่มบันทึกประวัติ)",
  loading: "กำลังคำนวณ…",
  duration: {
    minutes: "{{value}} นาที",
    hours: "{{value}} ชม.",
    days: "{{value}} วัน",
  },
} satisfies LocaleTranslation<typeof flowMetricsJa, "th">;
