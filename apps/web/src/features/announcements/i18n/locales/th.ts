import type { LocaleTranslation } from "@/shared/i18n";
import type { announcementsJa } from "../ja";

export default {
  help: "ประกาศจากผู้ดูแลขององค์กรคุณ และอัปเดตของ ProjectFlare",
  list: "ประกาศ",
  empty: "ยังไม่มีประกาศ",
  unread: "ยังไม่ได้อ่าน",
  justNow: "เมื่อสักครู่",
  markRead: "ทำเครื่องหมายว่าอ่านแล้ว",
  markAllRead: "ทำเครื่องหมายว่าอ่านแล้วทั้งหมด",
  releaseTitle: "อัปเดต ProjectFlare เป็น {{tag}} แล้ว",
  releaseAvailableTitle: "ProjectFlare {{tag}} เปิดตัวแล้ว",
  releaseAvailableHelp: 'อัปเดตได้จากแท็บ "ระบบ" ในการตั้งค่าองค์กร',
  openUpdates: "เปิดหน้าอัปเดต",
  releaseNotes: "บันทึกประจำรุ่น",
  system: "ProjectFlare",
  compose: "เขียนประกาศ",
  composeTitle: "เขียนประกาศ",
  composeHelp: 'ทุกคนในองค์กรจะได้รับในส่วน "ประกาศ"',
  title: "หัวข้อ",
  titlePlaceholder: "เช่น ปิดปรับปรุงช่วงเย็นวันที่ 28 ธ.ค.",
  body: "รายละเอียด (ไม่บังคับ)",
  post: "โพสต์",
  cancel: "ยกเลิก",
  delete: "ลบ",
  deleteConfirm: "ลบประกาศนี้ไหม?",
  failed: "บันทึกไม่ได้: {{message}}",
} satisfies LocaleTranslation<typeof announcementsJa, "th">;
