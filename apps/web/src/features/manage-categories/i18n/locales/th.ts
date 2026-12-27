import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "หมวดหมู่",
  description: "จัดหมวดหมู่งานตามประเภท เช่น ออกแบบ พัฒนา หรือเอกสาร เลือกหมวดหมู่ได้เมื่อสร้างหรือแก้ไขงาน",
  empty: "ยังไม่มีหมวดหมู่ เพิ่มได้ด้านล่าง",
  name: "ชื่อ",
  color: "สี",
  tasks: "{{count}} งาน",
  noTasks: "ไม่มีงาน",
  add: "เพิ่มหมวดหมู่",
  newName: "หมวดหมู่ใหม่ (เช่น ออกแบบ)",
  remove: "ลบ {{name}}",
  removeConfirm: "กดอีกครั้งเพื่อลบ งานในหมวดหมู่นี้จะยังอยู่ โดยไม่มีหมวดหมู่",
  readOnly: "ผู้แก้ไขและผู้ดูแลของโปรเจกต์เปลี่ยนหมวดหมู่ได้",
  errors: {
    category_name_required: "กรอกชื่อ",
    category_name_too_long: "ใช้ไม่เกิน 60 ตัวอักษร",
    category_name_taken: "มีหมวดหมู่อื่นใช้ชื่อนี้แล้ว",
    category_color_invalid: "สีไม่ถูกต้อง",
    failed: "บันทึกไม่ได้",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "th">;
