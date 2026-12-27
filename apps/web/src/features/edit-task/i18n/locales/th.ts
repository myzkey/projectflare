import type { LocaleTranslation } from "@/shared/i18n";
import type { editTaskJa } from "../ja";

export default {
  newTask: "งานใหม่",
  editTask: "แก้ไขงาน",
  create: "เพิ่มงาน",
  taskTitle: "ชื่องาน",
  dueBeforeStart: "วันครบกำหนดต้องเป็นวันเดียวกับหรือหลังวันที่เริ่ม",
  copySuffix: " (สำเนา)",
  draftFound: "คุณมีข้อมูลที่ยังไม่ได้บันทึกจาก {{date}}",
  draftFoundConflict: "คุณมีข้อมูลที่ยังไม่ได้บันทึกจาก {{date}} หลังจากนั้นมีคนอื่นเปลี่ยนงานนี้แล้ว",
  restoreDraft: "กู้คืนข้อมูล",
  discardDraft: "ทิ้ง",
  template: "เทมเพลต",
  noTemplate: "ไม่ใช้",
  replaceWithTemplate: "แทนที่สิ่งที่พิมพ์ไว้ด้วยค่าจากเทมเพลตไหม?",
  replace: "แทนที่",
} satisfies LocaleTranslation<typeof editTaskJa, "th">;
