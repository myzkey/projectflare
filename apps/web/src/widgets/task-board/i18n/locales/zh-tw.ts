import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "移至",
  moveTask: "移動：{{title}}",
  close: "關閉",
  showMore: "顯示更多（還有 {{remaining}} 項）",
} satisfies LocaleTranslation<typeof taskBoardJa, "zh-TW">;
