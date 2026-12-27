import type { LocaleTranslation } from "@/shared/i18n";
import type { taskJa } from "../ja";

export default {
  status: {
    todo: "ต้องทำ",
    in_progress: "กำลังทำ",
    review: "ตรวจทาน",
    done: "เสร็จแล้ว",
    archived: "เก็บถาวร",
  },
  priority: {
    low: "ต่ำ",
    medium: "กลาง",
    high: "สูง",
    urgent: "เร่งด่วน",
  },
  filter: {
    open: "เปิดอยู่",
    review: "ตรวจทาน",
    done: "เสร็จแล้ว",
    overdue: "เลยกำหนด",
  },
  tasks: "งาน",
  count: "{{count}} งาน",
  field: {
    description: "คำอธิบาย",
  },
  noDescription: "ไม่มีคำอธิบาย",
} satisfies LocaleTranslation<typeof taskJa, "th">;
