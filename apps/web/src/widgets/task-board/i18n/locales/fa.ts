import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "انتقال به",
  moveTask: "انتقال {{title}}",
  close: "بستن",
  showMore: "نمایش بیشتر ({{remaining}} مورد دیگر)",
} satisfies LocaleTranslation<typeof taskBoardJa, "fa">;
