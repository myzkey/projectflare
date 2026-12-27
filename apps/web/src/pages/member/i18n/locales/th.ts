import type { LocaleTranslation } from "@/shared/i18n";
import type { memberPageJa } from "../ja";

export default {
  back: "กลับไปที่สมาชิกขององค์กร",
  profile: "โปรไฟล์",
  joined: "เข้าร่วมเมื่อ {{date}}",
  openAccount: "เปิดการตั้งค่าส่วนตัว",
  projects: "โปรเจกต์",
  projectsHelp: "โปรเจกต์ที่บุคคลนี้เป็นสมาชิก เฉพาะที่คุณมองเห็นได้",
  viaWorkspace: "ในฐานะ{{role}}ขององค์กร บุคคลนี้เป็นผู้ดูแลของทุกโปรเจกต์",
  noProjects: "ไม่ได้อยู่ในโปรเจกต์ใด",
  openTasks: "งานที่รับผิดชอบและยังไม่เสร็จ {{count}} งาน",
  showTasks: "ดูงานของบุคคลนี้",
  open: "เปิด",
  notFound: "บุคคลนี้ไม่ใช่สมาชิกขององค์กร",
} satisfies LocaleTranslation<typeof memberPageJa, "th">;
