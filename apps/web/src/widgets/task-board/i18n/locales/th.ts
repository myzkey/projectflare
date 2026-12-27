import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  columns: "สถานะ",
  move: "ย้ายไปที่",
  moveTask: "ย้าย {{title}}",
  close: "ปิด",
} satisfies LocaleTranslation<typeof taskBoardJa, "th">;
