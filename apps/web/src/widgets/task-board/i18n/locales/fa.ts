import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  columns: "وضعیت‌ها",
  move: "انتقال به",
  moveTask: "انتقال {{title}}",
  close: "بستن",
} satisfies LocaleTranslation<typeof taskBoardJa, "fa">;
