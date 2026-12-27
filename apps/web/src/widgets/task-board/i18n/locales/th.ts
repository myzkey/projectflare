import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "ย้ายไปที่",
  moveTask: "ย้าย {{title}}",
  close: "ปิด",
  showMore: "แสดงเพิ่มเติม (เหลืออีก {{remaining}} รายการ)",
} satisfies LocaleTranslation<typeof taskBoardJa, "th">;
