import type { LocaleTranslation } from "@/shared/i18n";
import type { memberJa } from "../ja";

export default {
  unassigned: "ยังไม่ได้มอบหมาย",
  workspaceRole: {
    owner: "เจ้าของ",
    admin: "ผู้ดูแล",
    member: "สมาชิก",
  },
  workspaceRoleHelp: {
    owner: "จัดการทุกอย่างในองค์กร รวมถึงเจ้าของ",
    admin: "จัดการการตั้งค่าขององค์กร คำเชิญ และทุกโปรเจกต์",
    member: "เห็นเฉพาะโปรเจกต์ที่ตนเป็นสมาชิก",
  },
  projectRole: {
    admin: "ผู้ดูแล",
    editor: "ผู้แก้ไข",
    viewer: "ผู้ดูข้อมูล",
  },
  projectRoleHelp: {
    admin: "จัดการการตั้งค่า สมาชิก สถานะ และการเชื่อมต่อของโปรเจกต์ และส่งออกโปรเจกต์ได้",
    editor: "สร้างและแก้ไขงาน ความคิดเห็น และหน้าวิกิ",
    viewer: "ดูข้อมูลได้เท่านั้น",
  },
  you: "คุณ",
  role: "บทบาท",
  projectRoleLabel: "บทบาทในโปรเจกต์",
  remove: "นำออก",
  email: "อีเมล",
  noName: "ไม่มีชื่อ",
  error: {
    forbidden: "คุณไม่มีสิทธิ์ทำสิ่งนี้",
    owner_required: "เฉพาะเจ้าของเท่านั้นที่เพิ่มหรือเปลี่ยนเจ้าของได้",
    last_owner: "องค์กรต้องมีเจ้าของอย่างน้อยหนึ่งคน",
    already_member: "บุคคลนี้อยู่ในองค์กรแล้ว",
    invalid_email: "กรอกอีเมลที่ถูกต้อง",
    invitation_email_mismatch: "เข้าสู่ระบบด้วยอีเมลที่ได้รับคำเชิญ",
    invitation_not_found: "ไม่พบคำเชิญหรือคำเชิญหมดอายุแล้ว",
  },
} satisfies LocaleTranslation<typeof memberJa, "th">;
