import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  columns: "狀態",
  move: "移至",
  moveTask: "移動：{{title}}",
  close: "關閉",
} satisfies LocaleTranslation<typeof taskBoardJa, "zh-TW">;
