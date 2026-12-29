import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "สแตมป์",
  help: "อีโมจิเฉพาะขององค์กร ใช้แสดงความรู้สึกต่อความคิดเห็น สมาชิกทุกคนเพิ่มได้ ส่วนการลบทำได้เฉพาะผู้ที่เพิ่มและผู้ดูแล",
  name: "ชื่อ",
  nameHelp: "ตัวพิมพ์เล็กภาษาอังกฤษ ตัวเลข - และ _ (ไม่เกิน 32 ตัว) เว้นว่างไว้เพื่อใช้ชื่อไฟล์",
  upload: "อัปโหลดรูปภาพ",
  fileHint: "PNG, GIF, WebP หรือ JPEG ไม่เกิน 256 KB",
  empty: "ยังไม่มีสแตมป์",
  addedBy: "เพิ่มโดย {{name}} เมื่อ {{date}}",
  delete: "ลบ",
  deleteConfirm: "ลบ {{name}} ใช่ไหม รีแอคชันที่ใช้สแตมป์นี้จะถูกลบด้วย",
  added: "เพิ่ม {{name}} แล้ว",
  deleted: "ลบ {{name}} แล้ว",
} satisfies LocaleTranslation<typeof customEmojiJa, "th">;
