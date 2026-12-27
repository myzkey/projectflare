import type { LocaleTranslation } from "@/shared/i18n";
import type { ganttJa } from "../ja";

export default {
  title: "แกนต์ชาร์ต",
  scale: {
    label: "มาตราส่วน",
    day: "วัน",
    week: "สัปดาห์",
    month: "เดือน",
  },
  today: "วันนี้",
  fitAll: "แสดงทั้งหมด",
  fitAllHint: "สลับไปใช้มาตราส่วนที่แสดงงานที่มีกำหนดการทั้งหมด",
  showToday: "ไปที่วันนี้",
  showUndated: "แสดงงานที่ไม่มีกำหนดการ",
  undated: "ไม่มีช่วงเวลา",
  empty: "ยังไม่มีงานที่มีกำหนดการ ตั้งวันที่เริ่มหรือวันครบกำหนดเพื่อให้งานแสดงที่นี่",
  datedCount: "มีกำหนดการ {{dated}} จาก {{total}}",
  dragHint: "ลากแถบเพื่อย้าย หรือลากขอบเพื่อเปลี่ยนวันที่เริ่มหรือวันครบกำหนด",
  dependencies: "การพึ่งพา",
  columns: {
    task: "งาน",
    start: "เริ่ม",
    due: "ครบกำหนด",
  },
  legend: "คำอธิบายสัญลักษณ์",
  weekend: "วันหยุดสุดสัปดาห์",
  previous: "ช่วงก่อนหน้า",
  next: "ช่วงถัดไป",
  landscape: "หมุนเป็นแนวนอนเพื่อดูวันที่มากขึ้น",
} satisfies LocaleTranslation<typeof ganttJa, "th">;
