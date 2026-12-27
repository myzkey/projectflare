import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "สถานะ",
  count: "{{count}} สถานะ",
  name: "ชื่อสถานะ",
  color: "สีของสถานะ",
  position: "ลำดับ",
  new: "สถานะใหม่",
  done: "นับว่าเสร็จ",
  help: 'คอลัมน์ของบอร์ดและสถานะของงาน เรียงจากซ้ายไปขวาตามลำดับนี้ งานในสถานะที่ทำเครื่องหมายว่าเสร็จจะนับเป็นเสร็จในความคืบหน้า และไม่รวมอยู่ในตัวกรอง "เปิดอยู่" และรายการที่เลยกำหนด',
  drag: "ลากเพื่อจัดลำดับ {{name}}",
  moveUp: "ย้าย {{name}} ขึ้น",
  moveDown: "ย้าย {{name}} ลง",
  add: "เพิ่มสถานะ",
  errors: {
    nameTaken: "มีสถานะอื่นใช้ชื่อนี้แล้ว เลือกชื่ออื่น",
    failed: "บันทึกสถานะไม่ได้ โปรดลองอีกครั้ง",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "th">;
