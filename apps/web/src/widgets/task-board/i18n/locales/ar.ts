import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  columns: "الحالات",
  move: "نقل إلى",
  moveTask: "نقل {{title}}",
  close: "إغلاق",
} satisfies LocaleTranslation<typeof taskBoardJa, "ar">;
