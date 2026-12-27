import type { LocaleTranslation } from "@/shared/i18n";
import type { exportProjectJa } from "../ja";

export default {
  title: "ส่งออก",
  description: "ดาวน์โหลดข้อมูลของโปรเจกต์นี้เป็น ZIP ได้แก่ งาน (CSV และ JSON) ความคิดเห็น ประวัติ วิกิ (Markdown) สมาชิก และการตั้งค่า",
  withFiles: "รวมไฟล์แนบ",
  download: "ดาวน์โหลด ZIP",
  working: "กำลังส่งออก…",
  progress: "{{kind}} {{done}} / {{total}}",
  done: "ดาวน์โหลด {{name}} แล้ว",
  failed: "ส่งออกโปรเจกต์ไม่ได้",
} satisfies LocaleTranslation<typeof exportProjectJa, "th">;
