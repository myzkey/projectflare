import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "نقل إلى",
  moveTask: "نقل {{title}}",
  close: "إغلاق",
  showMore: "عرض المزيد ({{remaining}} متبقية)",
} satisfies LocaleTranslation<typeof taskBoardJa, "ar">;
