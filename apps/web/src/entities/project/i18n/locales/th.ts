import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  new: "โปรเจกต์ใหม่",
  details: "รายละเอียด",
  name: "ชื่อโปรเจกต์",
  slug: "URL",
  slugHelp: "เปิดได้ที่ {{path}}",
  slugRule: "ใช้อักษรอังกฤษตัวพิมพ์เล็ก ตัวเลข และขีดกลาง ไม่เกิน 50 ตัวอักษร และห้ามขึ้นต้นหรือลงท้ายด้วยขีดกลาง",
  slugTaken: "มีโปรเจกต์อื่นใช้ URL นี้แล้ว",
  description: "คำอธิบาย",
  startsOn: "วันที่เริ่ม",
  dueOn: "วันที่สิ้นสุด",
  members: "สมาชิก",
  membersHelp: "คุณจะเป็นผู้ดูแลของโปรเจกต์นี้ เลือกผู้ที่จะเข้าร่วมกับคุณและบทบาทของแต่ละคน",
  noOneElse: "ยังไม่มีสมาชิกคนอื่นในองค์กร คุณเชิญได้ภายหลัง",
  workspaceRole: "{{role}}ขององค์กร",
  adminEverywhere: "ผู้ดูแลของทุกโปรเจกต์",
  notAdded: "ไม่เพิ่ม",
  create: "สร้างโปรเจกต์",
  created: "สร้าง {{name}} แล้ว",
  adminsOnly: "เฉพาะเจ้าของและผู้ดูแลขององค์กรเท่านั้นที่สร้างโปรเจกต์ได้",
} satisfies LocaleTranslation<typeof projectJa, "th">;
