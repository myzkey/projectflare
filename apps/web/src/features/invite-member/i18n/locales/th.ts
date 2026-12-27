import type { LocaleTranslation } from "@/shared/i18n";
import type { inviteMemberJa } from "../ja";

export default {
  open: "เชิญสมาชิก",
  title: "เชิญเข้าองค์กร",
  project: "โปรเจกต์ที่จะเข้าร่วม (ไม่บังคับ)",
  noProject: "ไม่มี (เฉพาะองค์กร)",
  email: "อีเมลที่จะเชิญ",
  send: "ส่งคำเชิญ",
  sent: "ส่งคำเชิญไปที่ {{email}} แล้ว",
  added: "เพิ่ม {{email}} ในโปรเจกต์แล้ว",
  notSent: "ไม่ได้ส่งอีเมล ส่งลิงก์นี้ให้ {{email}} (ใช้ได้ถึง {{date}})",
  link: "ลิงก์คำเชิญ",
  copy: "คัดลอก",
  copied: "คัดลอกลิงก์คำเชิญแล้ว",
  hint: "ผู้ได้รับเชิญจะเข้าร่วมเมื่อเข้าสู่ระบบด้วยอีเมลนี้ แต่นโยบาย Cloudflare Access ของคุณต้องอนุญาตให้อีเมลนี้ (หรือโดเมนของอีเมล) เข้าสู่ระบบได้ก่อน",
  accessGuide: "วิธีอนุญาตใน Access",
} satisfies LocaleTranslation<typeof inviteMemberJa, "th">;
