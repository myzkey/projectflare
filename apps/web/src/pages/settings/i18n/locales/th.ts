import type { LocaleTranslation } from "@/shared/i18n";
import type { settingsJa } from "../ja";

export default {
  tabs: {
    general: "ทั่วไป",
    members: "สมาชิก",
    invitations: "คำเชิญ",
    system: "ระบบ",
    emoji: "สแตมป์",
  },
  general: "องค์กร",
  name: "ชื่อองค์กร",
  saved: "บันทึกข้อมูลองค์กรแล้ว",
  members: "สมาชิกขององค์กร",
  membersHelp: 'เจ้าของและผู้ดูแลจัดการได้ทุกโปรเจกต์ สมาชิกจะเห็นเฉพาะโปรเจกต์ที่ถูกเพิ่มไว้ใน "สมาชิก" ของโปรเจกต์',
  removeConfirm: "นำ {{name}} ออกจากองค์กรไหม? บุคคลนี้จะออกจากทุกโปรเจกต์ด้วย",
  removed: "นำ {{name}} ออกจากองค์กรแล้ว",
  invitations: "คำเชิญที่รอตอบรับ",
  noInvitations: "ไม่มีคำเชิญที่รอตอบรับ",
  invitedBy: "เชิญโดย {{name}}",
  expires: "ใช้ได้ถึง {{date}}",
  project: "โปรเจกต์: {{name}} ({{role}})",
  resend: "ส่งอีกครั้ง",
  resent: "ส่งคำเชิญอีกครั้งแล้ว",
  resentLink: "ไม่ได้ส่งอีเมล คัดลอกลิงก์ใหม่แล้ว",
  revoke: "เพิกถอน",
  revoked: "เพิกถอนคำเชิญแล้ว",
  readOnly: "เฉพาะเจ้าของและผู้ดูแลเท่านั้นที่เปลี่ยนการตั้งค่าองค์กรได้",
} satisfies LocaleTranslation<typeof settingsJa, "th">;
