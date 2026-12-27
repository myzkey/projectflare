import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  title: "ไมล์สโตน",
  description: "จุดหมายที่โปรเจกต์มุ่งไป เช่น การเปิดตัวหรือการตรวจทาน ใส่งานในไมล์สโตนเพื่อดูความคืบหน้าในหน้าภาพรวมและแกนต์ชาร์ต",
  empty: "ยังไม่มีไมล์สโตน เพิ่มได้ด้านล่าง",
  name: "ชื่อ",
  due: "วันครบกำหนด",
  tasks: "เสร็จแล้ว {{done}} จาก {{total}} งาน",
  noTasks: "ไม่มีงาน",
  add: "เพิ่มไมล์สโตน",
  newName: "ไมล์สโตนใหม่ (เช่น เปิดตัวรุ่นเบต้า)",
  remove: "ลบ {{name}}",
  removeConfirm: "กดอีกครั้งเพื่อลบ งานในไมล์สโตนนี้จะยังอยู่ โดยไม่มีไมล์สโตน",
  readOnly: "ผู้แก้ไขและผู้ดูแลของโปรเจกต์เปลี่ยนไมล์สโตนได้",
  errors: {
    milestone_name_required: "กรอกชื่อ",
    milestone_name_too_long: "ใช้ไม่เกิน 120 ตัวอักษร",
    milestone_name_taken: "มีไมล์สโตนอื่นใช้ชื่อนี้แล้ว",
    milestone_due_invalid: "วันครบกำหนดไม่ใช่วันที่ที่ถูกต้อง",
    failed: "บันทึกไม่ได้",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "th">;
