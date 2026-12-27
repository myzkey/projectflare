import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  title: "การตั้งค่าส่วนตัว",
  display: "การแสดงผล",
  language: "ภาษา",
  languageHint: "ภาษาของแอปในเบราว์เซอร์นี้",
  memberships: "การเป็นสมาชิก",
  membershipsHelp: "องค์กรและโปรเจกต์ที่คุณเป็นสมาชิก และบทบาทของคุณในแต่ละแห่ง",
  organization: "องค์กร",
  projects: "โปรเจกต์",
  open: "เปิด",
  leave: "ออก",
  leaveConfirm: "ออกจาก {{name}} หรือไม่ คุณจะเปิดโปรเจกต์ขององค์กรนี้ไม่ได้จนกว่าจะมีคนเชิญอีกครั้ง",
  leaveLastOwner: "คุณเป็นเจ้าของเพียงคนเดียวขององค์กรนี้ กรุณาตั้งคนอื่นเป็นเจ้าของก่อน",
} satisfies LocaleTranslation<typeof accountJa, "th">;
