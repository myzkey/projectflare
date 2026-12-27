import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "เพิ่มด่วน",
  taskTitle: "ชื่องาน",
  project: "โปรเจกต์",
  details: "ผู้รับผิดชอบและวันครบกำหนด",
  keepOpen: "เพิ่มอีก",
  create: "เพิ่ม",
  openForm: "เปิดฟอร์มเต็ม",
  created: "สร้าง {{key}} แล้ว",
  noProject: "ไม่มีโปรเจกต์ที่คุณเพิ่มงานได้",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "th">;
