import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  columns: "状态",
  move: "移动到",
  moveTask: "移动：{{title}}",
  close: "关闭",
} satisfies LocaleTranslation<typeof taskBoardJa, "zh-CN">;
