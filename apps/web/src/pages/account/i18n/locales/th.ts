import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  leave: "ออก",
  leaveConfirm: "ออกจาก {{name}} หรือไม่ คุณจะเปิดโปรเจกต์ขององค์กรนี้ไม่ได้จนกว่าจะมีคนเชิญอีกครั้ง",
  leaveLastOwner: "คุณเป็นเจ้าของเพียงคนเดียวขององค์กรนี้ กรุณาตั้งคนอื่นเป็นเจ้าของก่อน",
} satisfies LocaleTranslation<typeof accountJa, "th">;
