import type { LocaleTranslation } from "@/shared/i18n";
import type { editProfileJa } from "../ja";

export default {
  title: "โปรไฟล์",
  name: "ชื่อที่แสดง",
  nameHint: "แสดงบนงานที่คุณรับผิดชอบ ความคิดเห็นของคุณ และรายชื่อสมาชิก",
  email: "อีเมล",
  emailHint: "อีเมลที่คุณใช้เข้าสู่ระบบผ่าน Cloudflare Access เปลี่ยนที่นี่ไม่ได้",
  saved: "บันทึกโปรไฟล์แล้ว",
  invalidName: "กรอกชื่อที่แสดงความยาว 1 ถึง 80 ตัวอักษร",
} satisfies LocaleTranslation<typeof editProfileJa, "th">;
